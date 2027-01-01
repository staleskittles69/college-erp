import mongoose from "mongoose";
import LeaveRequest, { ILeaveRequest } from "@/models/LeaveRequest";
import Substitution, { ISubstitution } from "@/models/Substitution";
import Teacher, { ITeacher } from "@/models/Teacher";
import type { JwtPayload } from "@/lib/jwt";
import { collegeDateISO } from "@/lib/utils";
import { dateRange, periodKey, slotStatus, validateLeaveInput } from "@/lib/leave";
import { logAudit } from "@/server/audit/log";
import { notifyUsers } from "@/server/notifications/notify";
import { findTeacherByUserId, teacherNamesById } from "@/server/teachers/repository";
import { userName } from "@/server/users/repository";
import { HttpError, badRequest, conflict, notFound } from "@/server/http/errors";
import { getAffectedClasses, getAvailability, serializeLeave } from "./schedule";

// Teacher leave: a teacher asks, an admin approves (assigning a substitute per affected class
// period from the same department) or rejects. Rejecting an approved leave drops its covers.

const isoDay = (date: Date) => date.toISOString().slice(0, 10);
const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const rangeLabel = (leave: Pick<ILeaveRequest, "fromDate" | "toDate">) => {
  const from = isoDay(leave.fromDate);
  const to = isoDay(leave.toDate);
  return `${shortDate(from)}${from === to ? "" : ` – ${shortDate(to)}`}`;
};

/** A teacher's own requests (with who covers each class) and the classes they've been asked to cover. */
export async function myLeave(userId: string) {
  const teacher = await findTeacherByUserId(userId);
  if (!teacher) return { requests: [], covering: [] };

  const [requests, covers] = await Promise.all([
    LeaveRequest.find({ teacherId: teacher._id }).sort({ fromDate: -1 }).lean<ILeaveRequest[]>(),
    // Today's and upcoming covers I've been asked to take.
    Substitution.find({ substituteTeacherId: teacher._id, date: { $gte: new Date(collegeDateISO()) } }).sort({ date: 1, period: 1 }).lean<ISubstitution[]>(),
  ]);
  const mine = await Substitution.find({ leaveRequestId: { $in: requests.map((leave) => leave._id) } }).sort({ date: 1, period: 1 }).lean<ISubstitution[]>();
  const names = await teacherNamesById([...covers.map((cover) => cover.originalTeacherId), ...mine.map((cover) => cover.substituteTeacherId)]);

  return {
    requests: requests.map((leave) => ({
      ...serializeLeave(leave),
      substitutions: mine
        .filter((cover) => cover.leaveRequestId.toString() === leave._id.toString())
        .map((cover) => ({
          date: isoDay(cover.date),
          period: cover.period,
          subject: cover.subject,
          branch: cover.branch,
          section: cover.section,
          substituteName: names.get(cover.substituteTeacherId.toString()) ?? "Unknown",
        })),
    })),
    covering: covers.map((cover) => ({
      _id: cover._id.toString(),
      date: isoDay(cover.date),
      period: cover.period,
      time: cover.time,
      room: cover.room,
      subject: cover.subject,
      branch: cover.branch,
      year: cover.semester,
      section: cover.section,
      coveringFor: names.get(cover.originalTeacherId.toString()) ?? "Unknown",
    })),
  };
}

export async function requestLeave(actor: JwtPayload, input: { fromDate: unknown; toDate: unknown; reason: unknown }) {
  const validationError = validateLeaveInput(input, collegeDateISO());
  if (validationError) throw badRequest(validationError);
  const { fromDate, toDate } = input as { fromDate: string; toDate: string };

  const teacher = await findTeacherByUserId(actor.userId);
  if (!teacher) throw notFound("Teacher profile not found");

  const overlapping = await LeaveRequest.exists({
    teacherId: teacher._id,
    status: { $in: ["pending", "approved"] },
    fromDate: { $lte: new Date(toDate) },
    toDate: { $gte: new Date(fromDate) },
  });
  if (overlapping) throw conflict("You already have a pending or approved leave request on some of these dates.");

  const leave = await LeaveRequest.create({
    teacherId: teacher._id,
    userId: actor.userId,
    teacherName: teacher.name,
    department: teacher.department,
    fromDate: new Date(fromDate),
    toDate: new Date(toDate),
    reason: (input.reason as string).trim(),
  });
  await logAudit(actor, "create", "Leave", `Requested leave ${fromDate} to ${toDate}`, leave._id.toString());
  return serializeLeave(leave);
}

/** A teacher withdrawing one of their own requests that hasn't been decided yet. */
export async function withdrawLeave(actor: JwtPayload, id: string) {
  const leave = await LeaveRequest.findById(id).lean<ILeaveRequest>();
  if (!leave || leave.userId.toString() !== actor.userId) throw notFound("Leave request not found");
  if (leave.status !== "pending") throw conflict("Only a pending request can be withdrawn.");
  await LeaveRequest.deleteOne({ _id: id });
  await logAudit(actor, "delete", "Leave", "Withdrew leave request", id);
  return { success: true };
}

/** The latest 200 requests, pending first. */
export async function listLeaveRequests(status?: "pending" | "approved" | "rejected") {
  const requests = await LeaveRequest.find(status ? { status } : {}).sort({ createdAt: -1 }).limit(200).lean<ILeaveRequest[]>();
  const rank = (leave: ILeaveRequest) => (leave.status === "pending" ? 0 : 1);
  return requests.sort((a, b) => rank(a) - rank(b)).map((leave) => ({ ...serializeLeave(leave), department: leave.department }));
}

/** One request, every class it affects, and (while pending) which colleagues could cover each one. */
export async function leaveDetail(id: string) {
  const leave = await LeaveRequest.findById(id).lean<ILeaveRequest>();
  if (!leave) throw notFound("Leave request not found");
  const teacher = await Teacher.findById(leave.teacherId).lean<ITeacher>();
  if (!teacher) throw notFound("Teacher not found");

  const fromISO = isoDay(leave.fromDate);
  const toISO = isoDay(leave.toDate);
  const affected = await getAffectedClasses(teacher, fromISO, toISO);
  const covers = await Substitution.find({ leaveRequestId: leave._id }).lean<ISubstitution[]>();
  const coverNames = await teacherNamesById(covers.map((cover) => cover.substituteTeacherId));
  const coverFor = new Map(covers.map((cover) => [periodKey(isoDay(cover.date), cover.period), cover]));

  let availability: Array<{ teacher: { _id: string; name: string }; status: (date: string, period: number) => ReturnType<typeof slotStatus> }> = [];
  if (leave.status === "pending") {
    const colleagues = await Teacher.find({ department: teacher.department, _id: { $ne: teacher._id } }).sort({ name: 1 }).lean<ITeacher[]>();
    const dates = dateRange(fromISO, toISO);
    availability = await Promise.all(
      colleagues.map(async (colleague) => {
        const busy = await getAvailability(colleague, dates, id);
        return {
          teacher: { _id: colleague._id.toString(), name: colleague.name },
          status: (date: string, period: number) => slotStatus(busy, date, period),
        };
      })
    );
  }

  return {
    ...serializeLeave(leave),
    department: leave.department,
    classes: affected.map((cls) => {
      const cover = coverFor.get(periodKey(cls.date, cls.period));
      return {
        ...cls,
        year: cls.semester,
        substituteName: cover ? coverNames.get(cover.substituteTeacherId.toString()) ?? "Unknown" : null,
        // Everyone who could take it, colleagues with no clash first.
        candidates: availability
          .map((entry) => ({ ...entry.teacher, status: entry.status(cls.date, cls.period) }))
          .filter((candidate) => candidate.status !== "unavailable")
          .map(({ status, ...candidate }) => ({ ...candidate, hasClass: status === "has_class" }))
          .sort((a, b) => Number(a.hasClass) - Number(b.hasClass) || a.name.localeCompare(b.name)),
      };
    }),
  };
}

async function decide(leaveId: string, actor: JwtPayload, status: "approved" | "rejected", adminNote: string) {
  return (await LeaveRequest.findByIdAndUpdate(
    leaveId,
    { status, decidedBy: new mongoose.Types.ObjectId(actor.userId), decidedAt: new Date(), adminNote: adminNote || undefined },
    { returnDocument: "after" }
  ).lean<ILeaveRequest>())!;
}

/** Rejects a request — or undoes an approval, dropping its covers and telling the substitutes. */
export async function rejectLeave(actor: JwtPayload, id: string, adminNote: string) {
  const leave = await LeaveRequest.findById(id).lean<ILeaveRequest>();
  if (!leave) throw notFound("Leave request not found");
  if (leave.status === "rejected") throw conflict("This request is already rejected.");

  const actorName = await userName(actor.userId, "Admin");
  const range = rangeLabel(leave);
  const dropped = await Substitution.find({ leaveRequestId: leave._id }).lean<ISubstitution[]>();
  await Substitution.deleteMany({ leaveRequestId: leave._id });
  const updated = await decide(id, actor, "rejected", adminNote);

  await notifyUsers({
    recipientUserIds: [leave.userId.toString()],
    type: "leave_decision",
    actorUserId: actor.userId,
    actorName,
    title: "Leave rejected",
    preview: `${range}${adminNote ? ` — ${adminNote}` : ""}`,
    link: "/teachers/leave",
  });
  if (dropped.length > 0) {
    const substitutes = await Teacher.find({ _id: { $in: dropped.map((cover) => cover.substituteTeacherId) } }).select("userId").lean<Array<{ userId: mongoose.Types.ObjectId }>>();
    await notifyUsers({
      recipientUserIds: substitutes.map((substitute) => substitute.userId.toString()),
      type: "substitute_assigned",
      actorUserId: actor.userId,
      actorName,
      title: "Cover cancelled",
      preview: `${leave.teacherName}'s leave (${range}) was cancelled, so you no longer need to cover.`,
      link: "/teachers/leave",
    });
  }
  await logAudit(actor, "update", "Leave", `Rejected leave for ${leave.teacherName} (${range})`, id);
  return serializeLeave(updated);
}

export interface CoverChoice {
  date: string;
  period: number;
  substituteTeacherId: string;
}

/**
 * Approves a pending request with a substitute for some (or none) of its class periods. Only
 * classes the teacher really has can be covered — class details come from the timetable, never
 * from the browser — and each substitute must be a free colleague from the same department.
 */
export async function approveLeave(actor: JwtPayload, id: string, choices: CoverChoice[], adminNote: string) {
  const leave = await LeaveRequest.findById(id).lean<ILeaveRequest>();
  if (!leave) throw notFound("Leave request not found");
  if (leave.status !== "pending") throw conflict("Only a pending request can be approved.");
  const teacher = await Teacher.findById(leave.teacherId).lean<ITeacher>();
  if (!teacher) throw notFound("Teacher not found");

  const fromISO = isoDay(leave.fromDate);
  const toISO = isoDay(leave.toDate);
  const affected = await getAffectedClasses(teacher, fromISO, toISO);
  const affectedByKey = new Map(affected.map((cls) => [periodKey(cls.date, cls.period), cls]));

  const picks: Array<{ cls: (typeof affected)[number]; substituteTeacherId: string }> = [];
  const pickedKeys = new Set<string>();
  for (const choice of choices) {
    const key = periodKey(choice.date, choice.period);
    const cls = affectedByKey.get(key);
    if (!cls) throw badRequest("One of the substitute choices doesn't match a class in this leave.");
    if (pickedKeys.has(key)) throw badRequest("A class can only have one substitute.");
    pickedKeys.add(key);
    picks.push({ cls, substituteTeacherId: choice.substituteTeacherId });
  }

  const substitutes = await Teacher.find({ _id: { $in: [...new Set(picks.map((pick) => pick.substituteTeacherId))] } }).lean<ITeacher[]>();
  const substituteById = new Map(substitutes.map((substitute) => [substitute._id.toString(), substitute]));
  const dates = dateRange(fromISO, toISO);
  const availabilityById = new Map(
    await Promise.all(substitutes.map(async (substitute) => [substitute._id.toString(), await getAvailability(substitute, dates, id)] as const))
  );

  for (const pick of picks) {
    const substitute = substituteById.get(pick.substituteTeacherId);
    if (!substitute || substitute.department !== teacher.department || substitute._id.equals(teacher._id)) {
      throw badRequest("A substitute must be another teacher in the same department.");
    }
    if (slotStatus(availabilityById.get(pick.substituteTeacherId)!, pick.cls.date, pick.cls.period) === "unavailable") {
      throw new HttpError(409, `${substitute.name} is on leave or already covering a class in period ${pick.cls.period} on ${shortDate(pick.cls.date)}.`);
    }
  }

  if (picks.length > 0) {
    await Substitution.insertMany(
      picks.map(({ cls, substituteTeacherId }) => ({
        leaveRequestId: leave._id,
        date: new Date(cls.date),
        period: cls.period,
        time: cls.time,
        room: cls.room,
        subject: cls.subject,
        branch: cls.branch,
        semester: cls.semester,
        section: cls.section,
        originalTeacherId: teacher._id,
        substituteTeacherId,
      }))
    );
  }
  const updated = await decide(id, actor, "approved", adminNote);

  const actorName = await userName(actor.userId, "Admin");
  const range = rangeLabel(leave);
  const uncovered = affected.length - picks.length;
  await notifyUsers({
    recipientUserIds: [leave.userId.toString()],
    type: "leave_decision",
    actorUserId: actor.userId,
    actorName,
    title: "Leave approved",
    preview: `${range}${adminNote ? ` — ${adminNote}` : ""}`,
    link: "/teachers/leave",
  });
  for (const substitute of substitutes) {
    const theirs = picks.filter((pick) => pick.substituteTeacherId === substitute._id.toString());
    await notifyUsers({
      recipientUserIds: [substitute.userId.toString()],
      type: "substitute_assigned",
      actorUserId: actor.userId,
      actorName,
      title: `You're covering ${theirs.length} ${theirs.length === 1 ? "class" : "classes"}`,
      preview: `For ${teacher.name}: ${theirs.map(({ cls }) => `${shortDate(cls.date)} P${cls.period}`).join(", ")}`,
      link: "/teachers/leave",
    });
  }
  await logAudit(
    actor,
    "update",
    "Leave",
    `Approved leave for ${leave.teacherName} (${range}); ${picks.length} cover${picks.length === 1 ? "" : "s"} assigned, ${uncovered} uncovered`,
    id
  );
  return { ...serializeLeave(updated), covered: picks.length, uncovered };
}
