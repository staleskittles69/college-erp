import QRCode from "qrcode";
import GatePass, { IGatePass } from "@/models/GatePass";
import type { JwtPayload } from "@/lib/jwt";
import { collegeDateISO, collegeDayStart } from "@/lib/utils";
import {
  GATE_PASS_MAX_REQUESTS_PER_DAY,
  OPEN_GATE_PASS_STATUSES,
  collegeTime,
  displayStatus,
  formatLeaveTime,
  formatPassDate,
  nextStatus,
  passState,
} from "@/lib/gatePass";
import { logAudit } from "@/server/audit/log";
import { notifyUsers } from "@/server/notifications/notify";
import { findSectionMentor, isMentorOf, sectionsMentoredBy } from "@/server/sectionMentors/repository";
import { findStudentDoc, findStudentUser } from "@/server/students/repository";
import { userName } from "@/server/users/repository";
import { HttpError, conflict, forbidden, notFound } from "@/server/http/errors";
import { currentSlice, gatePassQrText, newGatePassSecret, sliceEndsAt } from "./code";
import { adminUserIds, approvedThisMonth, parentContacts, serializeGatePass } from "./repository";

// Gate passes: a student asks → their section's mentor approves (after phoning a parent) or
// rejects → an admin gives the final approval. Admins can also skip the mentor, or issue an
// emergency pass directly. Allowed status changes are defined by nextStatus() in lib/gatePass.ts.

// A second emergency pass for the same student this soon is almost certainly a double click.
const DUPLICATE_WINDOW_MS = 60 * 1000;
const when = (pass: Pick<IGatePass, "date" | "leaveTime">) => `${formatPassDate(pass.date)}, ${formatLeaveTime(pass.leaveTime)}`;

/** Passes plus each student's parent phone numbers and approvals this month, for deciding. */
async function withDecisionContext(passes: IGatePass[], today: string, now: Date) {
  const userIds = [...new Set(passes.map((pass) => pass.userId.toString()))];
  const [contacts, monthCounts] = await Promise.all([parentContacts(userIds), approvedThisMonth(userIds, today)]);
  return passes.map((pass) => ({
    ...serializeGatePass(pass, now),
    contacts: contacts.get(pass.userId.toString()) ?? [],
    approvedThisMonth: monthCounts.get(pass.userId.toString()) ?? 0,
  }));
}

// ---------- student ----------

export async function myPasses(userId: string) {
  const user = await findStudentUser(userId);
  const [mentor, passes] = await Promise.all([
    user?.branch && user.year && user.section ? findSectionMentor({ branch: user.branch, year: user.year, section: user.section }) : null,
    GatePass.find({ userId }).sort({ date: -1, createdAt: -1 }).limit(50).lean<IGatePass[]>(),
  ]);
  const now = new Date();
  return { mentor: mentor ? { name: mentor.teacherName } : null, passes: passes.map((pass) => serializeGatePass(pass, now)) };
}

/** A student asking to leave campus; it goes to their section's mentor first. Input already validated. */
export async function requestPass(actor: JwtPayload, input: { date: string; leaveTime: string; reason: string }, now: Date) {
  const [user, student] = await Promise.all([findStudentUser(actor.userId), findStudentDoc(actor.userId)]);
  if (!user?.branch || !user.year || !user.section || !student) throw conflict("Your student record is incomplete. Please contact the office.");

  const mentor = await findSectionMentor({ branch: user.branch, year: user.year, section: user.section });
  if (!mentor) throw conflict("Your section doesn't have a mentor yet. Please contact the office.");

  const [madeToday, sameDay] = await Promise.all([
    GatePass.countDocuments({ userId: actor.userId, source: "request", createdAt: { $gte: collegeDayStart(now) } }),
    GatePass.exists({ userId: actor.userId, date: input.date, status: { $in: OPEN_GATE_PASS_STATUSES } }),
  ]);
  if (madeToday >= GATE_PASS_MAX_REQUESTS_PER_DAY) throw new HttpError(429, `You can send at most ${GATE_PASS_MAX_REQUESTS_PER_DAY} requests a day.`);
  if (sameDay) throw conflict("You already have a request for that day. Cancel it first if you need to change it.");

  const pass = await GatePass.create({
    userId: actor.userId,
    rollNo: student.rollNo,
    studentName: user.name,
    branch: user.branch,
    year: user.year,
    section: user.section,
    ...input,
    status: "pending_mentor",
    source: "request",
    mentorUserId: mentor.teacherUserId,
    mentorName: mentor.teacherName,
    qrSecret: newGatePassSecret(),
  });

  await notifyUsers({
    recipientUserIds: [mentor.teacherUserId.toString()],
    type: "gate_pass_request",
    actorUserId: actor.userId,
    actorName: user.name,
    title: `Gate pass request from ${user.name}`,
    preview: `${when(input)}: ${input.reason}`,
    link: "/teachers/gate-passes",
  });
  return { pass: serializeGatePass(pass.toObject(), now) };
}

/** The student withdrawing their own request or pass, until its day is over. */
export async function cancelPass(actor: JwtPayload, id: string) {
  const pass = await GatePass.findOne({ _id: id, userId: actor.userId }).lean<IGatePass>();
  if (!pass) throw notFound("Request not found");
  const now = new Date();
  if (displayStatus(pass, now) === "expired" || !nextStatus("student", "cancel", pass.status)) {
    throw conflict("This request can no longer be cancelled.");
  }
  // Only goes through if nobody changed it since we read it.
  const updated = await GatePass.findOneAndUpdate(
    { _id: id, userId: actor.userId, status: pass.status },
    { status: "cancelled", cancelledAt: now },
    { returnDocument: "after" }
  ).lean<IGatePass>();
  if (!updated) throw conflict("This request was just updated. Refresh and try again.");
  return { pass: serializeGatePass(updated, now) };
}

/**
 * The live QR for the student's own approved pass, while it's valid. The page asks again every
 * ~25 seconds, and each answer is also the server confirming the pass is real.
 */
export async function passQr(actor: JwtPayload, id: string) {
  const pass = await GatePass.findOne({ _id: id, userId: actor.userId }).select("+qrSecret").lean<IGatePass>();
  if (!pass) throw notFound("Pass not found");
  const now = new Date();
  const serialized = serializeGatePass(pass, now);
  if (pass.status !== "approved") throw new HttpError(409, "This pass isn't approved.", { pass: serialized });

  const state = passState(pass, now);
  if (state !== "active") return { state, pass: serialized };

  const slice = currentSlice(now);
  const qr = await QRCode.toDataURL(gatePassQrText(pass.qrSecret, pass._id.toString(), slice), { errorCorrectionLevel: "M", margin: 1, width: 320 });
  return { state, qr, serverTime: now.toISOString(), refreshAt: sliceEndsAt(slice).toISOString(), pass: serialized };
}

// ---------- mentor ----------

/** Requests from the sections this teacher mentors: pending ones (to decide) or the history. */
export async function mentorQueue(actor: JwtPayload, view: "pending" | "history") {
  const sections = (await sectionsMentoredBy(actor.userId))
    .map(({ branch, year, section }) => ({ branch, year, section }))
    .sort((a, b) => a.branch.localeCompare(b.branch) || a.year - b.year || a.section.localeCompare(b.section));
  if (sections.length === 0) return { sections: [], passes: [], pendingCount: 0 };

  const today = collegeDateISO();
  const now = new Date();
  const pendingFilter = { $or: sections, status: "pending_mentor", date: { $gte: today } };
  const [passes, pendingCount] = await Promise.all([
    view === "pending"
      ? GatePass.find(pendingFilter).sort({ date: 1, leaveTime: 1 }).limit(200).lean<IGatePass[]>()
      : GatePass.find({ $or: sections, status: { $ne: "pending_mentor" } }).sort({ date: -1, createdAt: -1 }).limit(100).lean<IGatePass[]>(),
    GatePass.countDocuments(pendingFilter),
  ]);

  return {
    sections,
    pendingCount,
    passes:
      view === "pending"
        ? await withDecisionContext(passes, today, now)
        : passes.map((pass) => ({ ...serializeGatePass(pass, now), contacts: [], approvedThisMonth: 0 })),
  };
}

export async function mentorDecision(actor: JwtPayload, id: string, action: "approve" | "reject", note: string) {
  const pass = await GatePass.findById(id).lean<IGatePass>();
  if (!pass) throw notFound("Request not found");
  if (!(await isMentorOf(actor.userId, { branch: pass.branch, year: pass.year, section: pass.section }))) throw forbidden("You're not the mentor for this student's section.");

  const now = new Date();
  const status = nextStatus("mentor", action, pass.status);
  if (!status || displayStatus(pass, now) === "expired") throw conflict("This request has already been decided or has expired.");

  const mentorName = await userName(actor.userId, "Mentor");
  // Only goes through if it's still waiting for the mentor, so two quick clicks can't both count.
  const updated = await GatePass.findOneAndUpdate(
    { _id: id, status: "pending_mentor" },
    {
      status,
      mentorDecision: { approved: action === "approve", userId: actor.userId, name: mentorName, at: now, note: note || undefined, parentConfirmed: action === "approve" },
    },
    { returnDocument: "after" }
  ).lean<IGatePass>();
  if (!updated) throw conflict("This request has already been decided.");

  if (action === "approve") {
    await notifyUsers({
      recipientUserIds: await adminUserIds(),
      type: "gate_pass_request",
      actorUserId: actor.userId,
      actorName: mentorName,
      title: `Gate pass for ${pass.studentName} needs your approval`,
      preview: `${pass.rollNo} · ${when(pass)} · approved by mentor ${mentorName}`,
      link: "/admin/gate-passes",
    });
  }
  await notifyUsers({
    recipientUserIds: [pass.userId.toString()],
    type: "gate_pass_decision",
    actorUserId: actor.userId,
    actorName: mentorName,
    title: action === "approve" ? "Your mentor approved your gate pass" : "Your gate pass request was rejected",
    preview: action === "approve" ? `${when(pass)}. Now waiting for the admin.` : `${when(pass)}. ${note}`,
    link: "/student/gate-pass",
  });
  await logAudit(
    actor,
    "update",
    "GatePass",
    `${action === "approve" ? "Approved (parent confirmed)" : "Rejected"} gate pass request from ${pass.studentName} (${pass.rollNo}) for ${when(pass)}${note ? `: ${note}` : ""}`,
    id
  );
  return { pass: serializeGatePass(updated, now) };
}

// ---------- admin ----------

export type AdminView = "waiting" | "mentor" | "today";

/** Waiting for the admin, still waiting for a mentor, or approved for today — plus both pending counts. */
export async function adminQueue(view: AdminView) {
  const today = collegeDateISO();
  const now = new Date();
  const filters: Record<AdminView, Record<string, unknown>> = {
    waiting: { status: "pending_admin", date: { $gte: today } },
    mentor: { status: "pending_mentor", date: { $gte: today } },
    today: { status: "approved", date: today },
  };
  const [passes, waitingCount, mentorCount] = await Promise.all([
    GatePass.find(filters[view]).sort({ date: 1, leaveTime: 1 }).limit(200).lean<IGatePass[]>(),
    GatePass.countDocuments(filters.waiting),
    GatePass.countDocuments(filters.mentor),
  ]);
  return {
    waitingCount,
    mentorCount,
    passes:
      view === "today"
        ? passes.map((pass) => ({ ...serializeGatePass(pass, now), contacts: [], approvedThisMonth: 0 }))
        : await withDecisionContext(passes, today, now),
  };
}

/** One student's whole history (User id), with counts. */
export async function studentHistory(studentUserId: string) {
  const today = collegeDateISO();
  const now = new Date();
  const [total, month, passes] = await Promise.all([
    GatePass.countDocuments({ userId: studentUserId, status: "approved" }),
    approvedThisMonth([studentUserId], today),
    GatePass.find({ userId: studentUserId }).sort({ date: -1, createdAt: -1 }).limit(500).lean<IGatePass[]>(),
  ]);
  return { total, thisMonth: month.get(studentUserId) ?? 0, passes: passes.map((pass) => serializeGatePass(pass, now)) };
}

/** Emergency: an approved pass for right now, without the student asking or the mentor step. */
export async function issueEmergencyPass(actor: JwtPayload, studentUserId: string, reason: string) {
  const [user, student] = await Promise.all([findStudentUser(studentUserId), findStudentDoc(studentUserId)]);
  if (!user || user.role !== "student" || !student) throw notFound("Student not found");

  const recent = await GatePass.exists({
    userId: studentUserId,
    source: "admin_direct",
    createdAt: { $gte: new Date(Date.now() - DUPLICATE_WINDOW_MS) },
  });
  if (recent) throw conflict("Already issued for this student a moment ago.");

  const now = new Date();
  const adminName = await userName(actor.userId, "Admin");
  const pass = await GatePass.create({
    userId: studentUserId,
    rollNo: student.rollNo,
    studentName: user.name,
    branch: user.branch ?? "",
    year: user.year ?? 0,
    section: user.section ?? "",
    date: collegeDateISO(now),
    leaveTime: collegeTime(now),
    reason,
    status: "approved",
    source: "admin_direct",
    adminDecision: { approved: true, userId: actor.userId, name: adminName, at: now },
    qrSecret: newGatePassSecret(),
  });
  const total = await GatePass.countDocuments({ userId: studentUserId, status: "approved" });

  await notifyUsers({
    recipientUserIds: [studentUserId],
    type: "gate_pass_decision",
    actorUserId: actor.userId,
    actorName: adminName,
    title: "You've been given a gate pass for today",
    preview: reason || "Open it to show at the gate.",
    link: "/student/gate-pass",
  });
  await logAudit(actor, "create", "GatePass", `Issued an emergency gate pass to ${user.name} (${student.rollNo})${reason ? `: ${reason}` : ""}`, pass._id.toString());
  return { pass: serializeGatePass(pass.toObject(), now), total };
}

/** Final approval. Also works while still waiting for the mentor (recorded as skipping them). */
export async function adminDecision(actor: JwtPayload, id: string, action: "approve" | "reject", note: string) {
  const pass = await GatePass.findById(id).lean<IGatePass>();
  if (!pass) throw notFound("Request not found");
  const now = new Date();
  const status = nextStatus("admin", action, pass.status);
  if (!status || displayStatus(pass, now) === "expired") throw conflict("This request has already been decided or has expired.");

  const adminName = await userName(actor.userId, "Admin");
  const skippedMentor = pass.status === "pending_mentor";
  // Matching on the status we just read means a mentor deciding at the same moment can't be overwritten.
  const updated = await GatePass.findOneAndUpdate(
    { _id: id, status: pass.status },
    { status, adminDecision: { approved: action === "approve", userId: actor.userId, name: adminName, at: now, note: note || undefined, skippedMentor } },
    { returnDocument: "after" }
  ).lean<IGatePass>();
  if (!updated) throw conflict("This request was just updated. Refresh and try again.");

  await notifyUsers({
    recipientUserIds: [pass.userId.toString()],
    type: "gate_pass_decision",
    actorUserId: actor.userId,
    actorName: adminName,
    title: action === "approve" ? "Your gate pass is approved" : "Your gate pass request was rejected",
    preview: action === "approve" ? `${when(pass)}. Open it to show at the gate.` : `${when(pass)}. ${note}`,
    link: "/student/gate-pass",
  });
  await logAudit(
    actor,
    "update",
    "GatePass",
    `${action === "approve" ? "Approved" : "Rejected"} gate pass for ${pass.studentName} (${pass.rollNo}) for ${when(pass)}${skippedMentor ? " without waiting for the mentor" : ""}${note ? `: ${note}` : ""}`,
    id
  );
  return { pass: serializeGatePass(updated, now) };
}

/** Removes a pass or request entered by mistake. */
export async function deletePass(actor: JwtPayload, id: string) {
  const pass = await GatePass.findByIdAndDelete(id).lean<IGatePass>();
  if (!pass) throw notFound("Entry not found");
  await logAudit(actor, "delete", "GatePass", `Removed gate pass for ${pass.studentName} (${pass.rollNo}) on ${when(pass)}`, id);
  return { success: true };
}

