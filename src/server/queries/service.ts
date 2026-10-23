import type { JwtPayload } from "@/lib/auth";
import { logAudit } from "@/server/audit/log";
import { notifyUsers } from "@/server/notifications/notify";
import { myTeachers } from "@/server/students/service";
import { userName } from "@/server/users/repository";
import { forbidden, notFound } from "@/server/http/errors";
import { QueryStatus, createQuery, findQueries, findQuery, serializeQuery, setQueryStatus } from "./repository";

// Queries are one-off questions to the college office (admin) or, from students, to one of their
// own teachers. Ongoing staff conversations are a separate feature (server/messaging).

/**
 * Admins see every query (filterable); a teacher's "received" box shows queries sent to them;
 * everyone else sees the queries they sent.
 */
export function listQueries(actor: JwtPayload, query: { status?: QueryStatus; role?: "student" | "teacher"; box?: string }) {
  const filter: Record<string, unknown> = {};
  if (actor.role === "admin") {
    if (query.status) filter.status = query.status;
    if (query.role) filter.fromRole = query.role;
  } else if (actor.role === "teacher" && query.box === "received") {
    filter.toRole = "teacher";
    filter.toUserId = actor.userId;
    if (query.status) filter.status = query.status;
  } else {
    filter.fromUserId = actor.userId;
  }
  return findQueries(filter);
}

export async function sendQuery(actor: JwtPayload, input: { subject: string; message: string; toTeacherUserId?: string }) {
  const fromName = await userName(actor.userId);
  let recipient: { toRole: "admin" | "teacher"; toUserId?: string; toName: string } = { toRole: "admin", toName: "Admin" };

  // Only students can address a specific teacher, and only one of their own class's teachers
  // (checked here, not trusted from the client). Anyone else goes to the admin.
  if (actor.role === "student" && input.toTeacherUserId) {
    const teacher = (await myTeachers(actor.userId)).find((candidate) => candidate.userId === input.toTeacherUserId);
    if (teacher) recipient = { toRole: "teacher", toUserId: teacher.userId, toName: teacher.name };
  }

  const query = await createQuery({
    fromUserId: actor.userId,
    fromName,
    fromRole: actor.role as "student" | "teacher",
    ...recipient,
    subject: input.subject,
    message: input.message,
  });

  if (recipient.toUserId) {
    await notifyUsers({
      recipientUserIds: [recipient.toUserId],
      type: "query_received",
      actorUserId: actor.userId,
      actorName: fromName,
      title: `New query from ${fromName}`,
      preview: input.subject,
      link: "/teachers/queries",
    });
  }
  return query;
}

/** Admins can update any query; a teacher only the ones sent to them. Resolving needs a reply. */
export async function updateQueryStatus(actor: JwtPayload, id: string, status: QueryStatus, reply?: string) {
  const existing = await findQuery(id);
  if (!existing) throw notFound("Query not found");
  const isRecipientTeacher = actor.role === "teacher" && existing.toRole === "teacher" && existing.toUserId?.toString() === actor.userId;
  if (actor.role !== "admin" && !isRecipientTeacher) throw forbidden();

  const query = await setQueryStatus(id, status, status === "resolved" ? reply : undefined);
  if (!query) throw notFound("Query not found");
  await logAudit(actor, "update", "Query", `Marked query "${query.subject}" from ${query.fromName} as ${status}`, id);
  return { ...serializeQuery(query), reply: query.reply };
}
