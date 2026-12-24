import type { JwtPayload } from "@/lib/jwt";
import { canModifyOwned } from "@/lib/ownership";
import { logAudit } from "@/server/audit/log";
import { notifyUsers } from "@/server/notifications/notify";
import { NOT_YOUR_CLASS, mayTargetClass } from "@/server/teachers/access";
import { findUserPlacement, studentUserIdsFor } from "@/server/students/repository";
import { parentIdsByStudent } from "@/server/parents/repository";
import { userIdsWithRole, userName } from "@/server/users/repository";
import { forbidden, notFound } from "@/server/http/errors";
import { NoticeAudience, createNotice, deleteNotice, findNotice, findNotices, serializeNotice, updateNotice } from "./repository";

/**
 * Students see notices meant for students (or everyone) that target the whole college, their
 * branch, their year, or both. Staff see every notice.
 */
export async function listNotices(actor: JwtPayload, page: { skip: number; limit: number }) {
  if (actor.role === "student") return noticesForClass(await findUserPlacement(actor.userId), page);
  return findNotices({}, page);
}

/** What a student in this class (or their parent) sees. */
export function noticesForClass(placement: { branch?: string; year?: number } | null, page: { skip: number; limit: number }) {
  const filter: Record<string, unknown> = { audience: { $ne: "teachers" } };
  if (placement?.branch && placement.year) {
    filter.$or = [
      { targetBranch: null, targetYear: null },
      { targetBranch: placement.branch, targetYear: null },
      { targetBranch: null, targetYear: placement.year },
      { targetBranch: placement.branch, targetYear: placement.year },
    ];
  }
  return findNotices(filter, page);
}

export async function postNotice(
  actor: JwtPayload,
  input: { title: string; body: string; pinned: boolean; audience: NoticeAudience; targetBranch: string | null; targetYear: number | null }
) {
  const teachersOnly = input.audience === "teachers";
  // A teacher may only address the classes they teach; a staff-room notice has no class.
  if (!teachersOnly && !(await mayTargetClass(actor, { branch: input.targetBranch, year: input.targetYear }))) {
    throw forbidden(NOT_YOUR_CLASS);
  }

  const notice = await createNotice({
    title: input.title,
    body: input.body,
    createdBy: actor.userId,
    // Pinning is an admin-only power.
    pinned: actor.role === "admin" ? input.pinned : false,
    audience: input.audience,
    targetBranch: teachersOnly ? null : input.targetBranch,
    targetYear: teachersOnly ? null : input.targetYear,
  });
  await logAudit(actor, "create", "Notice", `Created notice "${notice.title}"`, notice._id.toString());

  const actorName = await userName(actor.userId, "Admin");
  if (input.audience !== "students") {
    await notifyUsers({
      recipientUserIds: await userIdsWithRole("teacher"),
      type: "notice_posted",
      actorUserId: actor.userId,
      actorName,
      title: "New notice",
      preview: notice.title,
      link: "/teachers/notices",
    });
  }
  // Students hear about the notices they can see: the same branch/year targeting as listNotices.
  if (input.audience !== "teachers") {
    const studentIds = await studentUserIdsFor({ branch: notice.targetBranch, year: notice.targetYear });
    const announcement = {
      type: "notice_posted" as const,
      actorUserId: actor.userId,
      actorName,
      title: "New announcement",
      preview: notice.title,
    };
    await notifyUsers({ ...announcement, recipientUserIds: studentIds, link: "/student/announcements" });
    const parentIds = new Set([...(await parentIdsByStudent(studentIds)).values()].flat());
    if (parentIds.size > 0) {
      await notifyUsers({ ...announcement, recipientUserIds: [...parentIds], link: "/parents/announcements" });
    }
  }

  const { createdBy: _createdBy, ...rest } = serializeNotice(notice);
  return rest;
}

export async function editNotice(actor: JwtPayload, id: string, changes: { title?: string; body?: string; pinned?: boolean }) {
  const notice = await findNotice(id);
  if (!notice) throw notFound("Notice not found");
  if (!canModifyOwned(actor, notice.createdBy)) throw forbidden();
  // Pinning stays an admin-only power, same as when a notice is created.
  if (changes.pinned !== undefined && actor.role !== "admin") throw forbidden("Only admins can pin notices");

  const updated = (await updateNotice(id, changes))!;
  await logAudit(actor, "update", "Notice", `Updated notice "${updated.title}"`, id);
  return { _id: id, title: updated.title, body: updated.body, pinned: updated.pinned, createdAt: updated.createdAt };
}

export async function removeNotice(actor: JwtPayload, id: string) {
  const notice = await findNotice(id);
  if (!notice) throw notFound("Notice not found");
  if (!canModifyOwned(actor, notice.createdBy)) throw forbidden();
  const deleted = await deleteNotice(id);
  if (!deleted) throw notFound("Notice not found");
  await logAudit(actor, "delete", "Notice", `Deleted notice "${deleted.title}"`, id);
  return { success: true };
}
