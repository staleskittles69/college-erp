import mongoose from "mongoose";
import { NextRequest, NextResponse } from "next/server";
import AuditLog from "@/models/AuditLog";
import SupportConsent, { ISupportConsent, SUPPORT_CONSENT_ID } from "@/models/SupportConsent";
import User from "@/models/User";
import type { JwtPayload } from "@/lib/jwt";
import { logAudit } from "@/server/audit/log";
import { endAllSessions, startSession } from "@/server/auth/sessions";
import { forbidden, HttpError } from "@/server/http/errors";
import { pauseMessage } from "./pause";
import { getSettings, isConnected } from "./settings";

// Support visits: the owner of the ERP looks around this site as an admin would, without being able to
// change anything. Only possible while an admin here allows it. Callers must have run connectDB().

const CONSENT_MS = 24 * 60 * 60 * 1000;
export const VISIT_SECONDS = 30 * 60;
const ENTITY = "Support access";

// Visits use this account, never a real person's. It has no email and no usable password, and its role
// ("support") isn't one that can log in, so a ticket from the control panel is the only way in.
const SUPPORT_USER_ID = new mongoose.Types.ObjectId("5e9900000000000000000001");
const SUPPORT_NAME = "ERP Support";

/** The permission in force now, or null. */
export async function currentConsent(): Promise<ISupportConsent | null> {
  if (!isConnected()) return null;
  // Checked here too: MongoDB can take a minute to delete an expired one.
  return SupportConsent.findOne({ _id: SUPPORT_CONSENT_ID, allowedUntil: { $gt: new Date() } }).lean<ISupportConsent | null>();
}

/** What the admin's Settings page shows. */
export async function describeConsent() {
  const consent = await currentConsent();
  return { connected: isConnected(), allowedUntil: consent?.allowedUntil.toISOString() ?? null, allowedBy: consent?.allowedByName ?? null };
}

export async function allowSupport(auth: JwtPayload) {
  if (!isConnected()) throw forbidden();
  if (!(await currentConsent())) {
    const admin = await User.findById(auth.userId).select("name").lean<{ name: string } | null>();
    const now = Date.now();
    await SupportConsent.updateOne(
      { _id: SUPPORT_CONSENT_ID },
      { allowedFrom: new Date(now), allowedUntil: new Date(now + CONSENT_MS), allowedByName: admin?.name ?? "Unknown" },
      { upsert: true }
    );
    await logAudit(auth, "create", ENTITY, "Allowed ERP support to visit for 24 hours (view only)");
  }
  return describeConsent();
}

/** Takes the permission back and ends any visit going on. */
export async function withdrawSupport(auth: JwtPayload) {
  const { deletedCount } = await SupportConsent.deleteOne({ _id: SUPPORT_CONSENT_ID });
  const ended = await endAllSessions(SUPPORT_USER_ID.toString());
  if (deletedCount || ended) {
    await logAudit(auth, "delete", ENTITY, ended ? "Withdrew support access and ended the visit in progress" : "Withdrew support access");
  }
  return describeConsent();
}

const logVisit = (description: string) =>
  AuditLog.create({ actorName: SUPPORT_NAME, actorRole: "platform", action: "update", entityType: ENTITY, description });

const claimText = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

/** Exchanges a ticket the control panel signed (already checked by platformRoute) for a visit. */
export async function startVisit(request: NextRequest, claims: Record<string, unknown>): Promise<NextResponse> {
  const who = claimText(claims.who, 100);
  const why = claimText(claims.why, 500);
  if (!who || !why) throw new HttpError(400, "This support link is incomplete");
  const settings = await getSettings();
  if (settings.status === "suspended") throw forbidden(pauseMessage(settings)!);
  const consent = await currentConsent();
  if (!consent) throw forbidden("This institution hasn't allowed support access, or it has run out.");

  await User.updateOne(
    { _id: SUPPORT_USER_ID },
    { $setOnInsert: { name: SUPPORT_NAME, role: "support", password: "!" } },
    { upsert: true }
  );
  await endAllSessions(SUPPORT_USER_ID.toString());
  // Logged first: a visit that can't be recorded doesn't start.
  await logVisit(`Support visit started by ${who} (view only, 30 minutes at most). Reason: ${why}`);

  const secondsAllowed = Math.floor((consent.allowedUntil.getTime() - Date.now()) / 1000);
  const response = NextResponse.json({ success: true });
  await startSession({ _id: SUPPORT_USER_ID, role: "admin" }, request, response, {
    support: true,
    ttlSeconds: Math.max(1, Math.min(VISIT_SECONDS, secondsAllowed)),
  });
  return response;
}

export const logVisitEnd = () => logVisit("Support visit ended");
