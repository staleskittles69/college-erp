import AuditLog from "@/models/AuditLog";
import AuthEvent, { AUTH_EVENT_TYPES } from "@/models/AuthEvent";
import { toIdString } from "@/lib/utils";

// Both logs expire after 90 days (TTL indexes), so a longer window would only look empty.
export const LOG_RETENTION_DAYS = 90;

const since = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

export async function findAuditLogs(options: { limit: number; days?: number }) {
  const logs = await AuditLog.find(options.days ? { createdAt: { $gte: since(options.days) } } : {})
    .sort({ createdAt: -1 })
    .limit(options.limit)
    .lean();
  return logs.map((log) => ({
    _id: toIdString(log._id),
    actorName: log.actorName,
    actorRole: log.actorRole,
    action: log.action,
    entityType: log.entityType,
    description: log.description,
    createdAt: log.createdAt,
  }));
}

/** `type` is one event type, or "problems" for failed and blocked logins. */
export async function findLoginActivity(options: { limit: number; days?: number; type?: string }) {
  const filter: Record<string, unknown> = {};
  if (options.days) filter.createdAt = { $gte: since(options.days) };
  if (options.type === "problems") filter.type = { $in: ["login_failed", "login_blocked"] };
  else if (options.type && (AUTH_EVENT_TYPES as readonly string[]).includes(options.type)) filter.type = options.type;

  const events = await AuthEvent.find(filter).sort({ createdAt: -1 }).limit(options.limit).lean();
  return events.map((event) => ({
    _id: toIdString(event._id),
    type: event.type,
    userName: event.userName ?? null,
    role: event.role ?? null,
    identifier: event.identifier ?? null,
    ip: event.ip ?? null,
    userAgent: event.userAgent ?? null,
    detail: event.detail ?? null,
    createdAt: event.createdAt,
  }));
}
