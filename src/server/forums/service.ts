import mongoose from "mongoose";
import Forum, { IForum } from "@/models/Forum";
import ForumMessage, { IForumMessage } from "@/models/ForumMessage";
import Notification from "@/models/Notification";
import User from "@/models/User";
import type { JwtPayload } from "@/lib/jwt";
import type { ForumCategory } from "@/lib/forumCategories";
import { containsBannedWords } from "@/lib/forumContentFilter";
import { reportError } from "@/lib/reportError";
import { logAudit } from "@/server/audit/log";
import { userName } from "@/server/users/repository";
import { badRequest, forbidden, notFound } from "@/server/http/errors";
import { pushToUsers } from "@/server/notifications/push";

// Student forums: students create them and chat; teachers can join, and moderate (delete) any
// forum or message; admins can do everything.

const MESSAGE_LIMIT = 200;
const MENTION_PREVIEW_LENGTH = 140;
export const MAX_FORUM_NAME = 60;
export const MAX_FORUM_MESSAGE = 2000;
const BANNED = "Your message contains language that isn't allowed here. Please edit it and try again.";

function serializeForum(forum: IForum) {
  return {
    _id: forum._id.toString(),
    name: forum.name,
    category: forum.category,
    createdByUserId: forum.createdByUserId.toString(),
    createdByName: forum.createdByName,
    createdAt: forum.createdAt,
  };
}

function serializeMessage(message: IForumMessage) {
  return {
    _id: message._id.toString(),
    forumId: message.forumId.toString(),
    senderUserId: message.senderUserId.toString(),
    senderName: message.senderName,
    senderRole: message.senderRole,
    text: message.text,
    mentions: (message.mentions ?? []).map((mention) => ({ userId: mention.userId.toString(), name: mention.name })),
    createdAt: message.createdAt,
  };
}

const canRename = (forum: IForum, actor: JwtPayload) => actor.role === "admin" || forum.createdByUserId.toString() === actor.userId;
const canDelete = (forum: IForum, actor: JwtPayload) =>
  actor.role === "admin" || actor.role === "teacher" || forum.createdByUserId.toString() === actor.userId;

/** Forums (optionally of one category) with message counts and the latest message, most active first. */
export async function listForums(category?: ForumCategory) {
  const forums = await Forum.find(category ? { category } : {}).lean<IForum[]>();
  const stats = await ForumMessage.aggregate<{ _id: mongoose.Types.ObjectId; count: number; last: { text: string; senderName: string; createdAt: Date } }>([
    { $match: { forumId: { $in: forums.map((forum) => forum._id) } } },
    { $sort: { createdAt: -1 } },
    { $group: { _id: "$forumId", count: { $sum: 1 }, last: { $first: { text: "$text", senderName: "$senderName", createdAt: "$createdAt" } } } },
  ]);
  const byForum = new Map(stats.map((entry) => [entry._id.toString(), entry]));

  return forums
    .map((forum) => {
      const entry = byForum.get(forum._id.toString());
      return {
        ...serializeForum(forum),
        messageCount: entry?.count ?? 0,
        lastActivityAt: entry?.last.createdAt ?? forum.createdAt,
        lastMessagePreview: entry?.last.text ?? null,
        lastMessageSenderName: entry?.last.senderName ?? null,
      };
    })
    .sort((a, b) => new Date(b.lastActivityAt).getTime() - new Date(a.lastActivityAt).getTime());
}

export async function createForum(actor: JwtPayload, name: string, category: ForumCategory) {
  const forum = await Forum.create({ name, category, createdByUserId: actor.userId, createdByName: await userName(actor.userId) });
  return { ...serializeForum(forum), messageCount: 0, lastActivityAt: forum.createdAt, lastMessagePreview: null, lastMessageSenderName: null };
}

async function requireForum(id: string) {
  const forum = await Forum.findById(id).lean<IForum>();
  if (!forum) throw notFound("Forum not found");
  return forum;
}

export async function getForum(id: string) {
  return serializeForum(await requireForum(id));
}

export async function renameForum(actor: JwtPayload, id: string, name: string) {
  const forum = await requireForum(id);
  if (!canRename(forum, actor)) throw forbidden();
  const updated = (await Forum.findByIdAndUpdate(id, { name }, { returnDocument: "after" }).lean<IForum>())!;
  await logAudit(actor, "update", "Forum", `Renamed forum to "${name}"`, id);
  return serializeForum(updated);
}

export async function deleteForum(actor: JwtPayload, id: string) {
  const forum = await requireForum(id);
  if (!canDelete(forum, actor)) throw forbidden();
  await ForumMessage.deleteMany({ forumId: forum._id });
  await Forum.deleteOne({ _id: forum._id });
  await logAudit(actor, "delete", "Forum", `Deleted forum "${forum.name}"`, id);
  return { success: true };
}

/** The latest messages, oldest first for chat display. */
export async function listForumMessages(forumId: string) {
  const messages = await ForumMessage.find({ forumId }).sort({ createdAt: -1 }).limit(MESSAGE_LIMIT).lean<IForumMessage[]>();
  return messages.reverse().map(serializeMessage);
}

/**
 * Posts a message. Students may @mention teachers: the ids the page sends are only candidates and
 * are re-checked against real teacher accounts here; each mentioned teacher gets a notification.
 */
export async function postForumMessage(actor: JwtPayload, forumId: string, text: string, mentionedUserIds: string[]) {
  if (containsBannedWords(text)) throw badRequest(BANNED);
  const forum = await requireForum(forumId);
  const senderName = await userName(actor.userId);

  let mentions: { userId: mongoose.Types.ObjectId; name: string }[] = [];
  if (actor.role === "student" && mentionedUserIds.length > 0) {
    mentions = (
      await User.find({ _id: { $in: [...new Set(mentionedUserIds)] }, role: "teacher" })
        .select("name")
        .lean<{ _id: mongoose.Types.ObjectId; name: string }[]>()
    ).map((teacher) => ({ userId: teacher._id, name: teacher.name }));
  }

  const message = await ForumMessage.create({ forumId, senderUserId: actor.userId, senderName, senderRole: actor.role, text, mentions });

  if (mentions.length > 0) {
    const preview = text.length > MENTION_PREVIEW_LENGTH ? `${text.slice(0, MENTION_PREVIEW_LENGTH)}…` : text;
    try {
      await Notification.insertMany(
        mentions.map((mention) => ({
          recipientUserId: mention.userId,
          type: "forum_mention",
          actorUserId: actor.userId,
          actorName: senderName,
          forumId: forum._id,
          forumName: forum.name,
          messageId: message._id,
          messagePreview: preview,
        }))
      );
      // Only teachers can be mentioned, so the link goes into the teacher portal.
      await pushToUsers(
        mentions.map((mention) => mention.userId.toString()),
        { title: `${senderName} mentioned you in ${forum.name}`, body: preview, link: `/teachers/forums?forum=${forum._id}` }
      );
    } catch (error) {
      // A notification failure should never break the message send itself.
      reportError("Forum mention notification insert failed", error);
    }
  }
  return serializeMessage(message);
}

/** Senders can delete their own messages; teachers and admins moderate (and that is audited). */
export async function deleteForumMessage(actor: JwtPayload, messageId: string) {
  const message = await ForumMessage.findById(messageId).lean<IForumMessage>();
  if (!message) throw notFound("Message not found");
  const isOwner = message.senderUserId.toString() === actor.userId;
  if (!isOwner && actor.role !== "teacher" && actor.role !== "admin") throw forbidden();

  await ForumMessage.deleteOne({ _id: messageId });
  if (!isOwner) await logAudit(actor, "delete", "ForumMessage", `Removed a message from ${message.senderName} in a forum`, messageId);
  return { success: true };
}
