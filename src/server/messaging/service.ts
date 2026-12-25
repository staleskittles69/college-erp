import mongoose from "mongoose";
import Conversation, { IConversation, IConversationParticipant } from "@/models/Conversation";
import Message, { IMessage } from "@/models/Message";
import Notification from "@/models/Notification";
import type { JwtPayload } from "@/lib/jwt";
import type { Auth } from "@/server/auth/request";
import { containsBannedWords } from "@/lib/forumContentFilter";
import { reportError } from "@/lib/reportError";
import { findUserBasics, userName } from "@/server/users/repository";
import { badRequest, forbidden, notFound } from "@/server/http/errors";
import { pushEach } from "@/server/notifications/push";
import { buildDmParticipantKey, getOrCreateStaffGroupConversation } from "./repository";

// Staff direct messages and the "All Staff" group. Students don't use this — they send Queries.

const MESSAGE_LIMIT = 200;
const NOTIFICATION_PREVIEW_LENGTH = 140;
const STAFF_PORTAL_HOME: Record<IConversationParticipant["role"], string> = { admin: "/admin", teacher: "/teachers" };
export const MAX_MESSAGE_LENGTH = 2000;

function serializeConversation(conversation: IConversation, meId: string) {
  const mine = conversation.participants.find((participant) => participant.userId.toString() === meId);
  const other = conversation.kind === "dm" ? conversation.participants.find((participant) => participant.userId.toString() !== meId) : null;
  return {
    _id: conversation._id.toString(),
    kind: conversation.kind,
    name: conversation.kind === "group" ? conversation.name ?? "All Staff" : other?.name ?? "Unknown",
    otherUserId: other?.userId?.toString() ?? null,
    otherRole: other?.role ?? null,
    participants: conversation.participants.map((participant) => ({
      userId: participant.userId.toString(),
      name: participant.name,
      role: participant.role,
    })),
    lastMessageAt: conversation.lastMessageAt,
    lastMessagePreview: conversation.lastMessagePreview ?? null,
    lastMessageSenderName: conversation.lastMessageSenderName ?? null,
    unread: mine ? new Date(conversation.lastMessageAt) > new Date(mine.lastReadAt) : false,
  };
}

function serializeMessage(message: IMessage) {
  return {
    _id: message._id.toString(),
    conversationId: message.conversationId.toString(),
    senderUserId: message.senderUserId.toString(),
    senderName: message.senderName,
    senderRole: message.senderRole,
    text: message.text,
    createdAt: message.createdAt,
  };
}

/** The staff group first, then direct messages by latest activity. */
export async function listConversations(actor: Auth) {
  // This can add missing staff to the group, and a support visit must not change anything.
  if (!actor.supportEndsAt) await getOrCreateStaffGroupConversation();
  const conversations = await Conversation.find({ "participants.userId": actor.userId }).lean<IConversation[]>();
  return conversations
    .map((conversation) => serializeConversation(conversation, actor.userId))
    .sort((a, b) => {
      if (a.kind === "group" && b.kind !== "group") return -1;
      if (b.kind === "group" && a.kind !== "group") return 1;
      return new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime();
    });
}

/** Opens (or returns the existing) direct conversation with another admin or teacher. */
export async function startDirectConversation(actor: JwtPayload, recipientUserId: string) {
  if (recipientUserId === actor.userId) throw badRequest("Cannot start a conversation with yourself");
  const recipient = await findUserBasics(recipientUserId);
  if (!recipient || (recipient.role !== "admin" && recipient.role !== "teacher")) throw notFound("Recipient not found");

  const participantKey = buildDmParticipantKey(actor.userId, recipientUserId);
  let conversation = await Conversation.findOne({ participantKey }).lean<IConversation>();
  if (!conversation) {
    try {
      conversation = (
        await Conversation.create({
          kind: "dm",
          participantKey,
          participants: [
            { userId: actor.userId, name: await userName(actor.userId), role: actor.role, lastReadAt: new Date() },
            { userId: recipientUserId, name: recipient.name ?? "Unknown", role: recipient.role, lastReadAt: new Date(0) },
          ],
          lastMessageAt: new Date(),
        })
      ).toObject() as IConversation;
    } catch {
      // Race: another request created the same DM first — use theirs.
      conversation = await Conversation.findOne({ participantKey }).lean<IConversation>();
      if (!conversation) throw new Error("Failed to create or find conversation");
    }
  }
  return serializeConversation(conversation, actor.userId);
}

async function requireMembership(conversationId: string, userId: string) {
  const conversation = await Conversation.findById(conversationId).select("participants").lean<{ participants: { userId: mongoose.Types.ObjectId }[] }>();
  if (!conversation) throw notFound("Conversation not found");
  if (!conversation.participants.some((participant) => participant.userId.toString() === userId)) throw forbidden();
}

/** The latest messages, oldest first for chat display. */
export async function listMessages(actor: JwtPayload, conversationId: string) {
  await requireMembership(conversationId, actor.userId);
  const messages = await Message.find({ conversationId }).sort({ createdAt: -1 }).limit(MESSAGE_LIMIT).lean<IMessage[]>();
  return messages.reverse().map(serializeMessage);
}

export async function sendMessage(actor: JwtPayload, conversationId: string, text: string) {
  if (containsBannedWords(text)) {
    throw badRequest("Your message contains language that isn't allowed here. Please edit it and try again.");
  }
  const conversation = await Conversation.findById(conversationId);
  if (!conversation) throw notFound("Conversation not found");
  const sender = conversation.participants.find((participant: IConversationParticipant) => participant.userId.toString() === actor.userId);
  if (!sender) throw forbidden();

  const message = await Message.create({ conversationId, senderUserId: actor.userId, senderName: sender.name, senderRole: actor.role, text });

  conversation.lastMessageAt = message.createdAt;
  conversation.lastMessagePreview = text;
  conversation.lastMessageSenderName = sender.name;
  sender.lastReadAt = message.createdAt;
  await conversation.save();

  const recipients = conversation.participants.filter((participant: IConversationParticipant) => participant.userId.toString() !== actor.userId);
  if (recipients.length > 0) {
    const conversationName = conversation.kind === "group" ? conversation.name : undefined;
    const preview = text.length > NOTIFICATION_PREVIEW_LENGTH ? `${text.slice(0, NOTIFICATION_PREVIEW_LENGTH)}…` : text;
    try {
      await Notification.insertMany(
        recipients.map((recipient: IConversationParticipant) => ({
          recipientUserId: recipient.userId,
          type: "new_message",
          actorUserId: actor.userId,
          actorName: sender.name,
          conversationId: conversation._id,
          conversationName,
          messageId: message._id,
          messagePreview: preview,
        }))
      );
      // Same wording as the bell. Each recipient's link opens the messages page in their own portal.
      const title = conversationName ? `${sender.name} posted in ${conversationName}` : `${sender.name} sent you a message`;
      await pushEach(
        recipients.map((recipient: IConversationParticipant) => ({
          userId: recipient.userId.toString(),
          message: { title, body: preview, link: `${STAFF_PORTAL_HOME[recipient.role]}/messages?conversation=${conversation._id}` },
        }))
      );
    } catch (error) {
      // A notification failure should never break the message send itself.
      reportError("Message notification insert failed", error);
    }
  }
  return serializeMessage(message);
}

export async function markConversationRead(actor: JwtPayload, conversationId: string) {
  const result = await Conversation.updateOne(
    { _id: conversationId, "participants.userId": actor.userId },
    { $set: { "participants.$.lastReadAt": new Date() } }
  );
  if (result.matchedCount === 0) throw notFound("Conversation not found");
  return { success: true };
}
