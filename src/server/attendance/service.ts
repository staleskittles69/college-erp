import type { JwtPayload } from "@/lib/jwt";
import { DAILY_ATTENDANCE, PERIODS } from "@/lib/academics";
import { IS_SCHOOL } from "@/shared/institution";
import { isMentorOf } from "@/server/sectionMentors/repository";
import { logAudit } from "@/server/audit/log";
import { canMarkAttendance, findTeacher } from "@/server/teachers/access";
import { alertParentsOfAbsence, alreadyAbsent } from "./alerts";
import { badRequest, forbidden, notFound } from "@/server/http/errors";
import {
  AttendanceFilter,
  AttendanceMark,
  correctAttendance,
  findAttendance,
  findStudentClasses,
  serializeAttendance,
  studentUserIdsInClass,
  upsertAttendance,
  upsertOneAttendance,
} from "./repository";

export interface AttendanceQuery {
  studentId?: string;
  subject?: string;
  period?: string;
  from?: string;
  to?: string;
  branch?: string;
  semester?: string;
  year?: string;
  section?: string;
}

/** Students only ever see their own records; staff must narrow the request somehow. */
export async function listAttendance(actor: JwtPayload, query: AttendanceQuery) {
  const studentId = actor.role === "student" ? actor.userId : query.studentId;
  const { branch, semester, year, section, from, to } = query;

  // An unfiltered call would return every attendance record in the college.
  if (!studentId && !branch && !semester && !year && !section && !from && !to) {
    throw badRequest("Pick a student, class, or date range.");
  }

  const filter: AttendanceFilter = {};
  if (studentId) filter.studentId = studentId;
  if (query.subject) filter.subject = query.subject;
  if (query.period && PERIODS.includes(Number(query.period))) filter.period = Number(query.period);
  if (from || to) {
    filter.date = {};
    if (from) filter.date.$gte = new Date(from);
    if (to) filter.date.$lte = new Date(to);
  }

  // branch/year/section aren't stored on Attendance — resolve them through the students' User records.
  if ((branch || semester || year || section) && !filter.studentId) {
    const classYear = year ? Number(year) : semester ? Math.ceil(Number(semester) / 2) : undefined;
    filter.studentId = { $in: await studentUserIdsInClass({ branch, year: classYear, section }) };
  }

  return findAttendance(filter);
}

export interface MarkAttendanceInput {
  subject: string;
  date: string;
  period: number;
  marks: AttendanceMark[];
  bulk: boolean;
}

/**
 * Records attendance for one or many students in one class period. Teachers may only mark their
 * own classes and subjects, or a class they're covering at that period; admins may mark any.
 * Schools keep one register a day, taken by the class teacher.
 */
export async function markAttendance(actor: JwtPayload, request: MarkAttendanceInput) {
  const input = IS_SCHOOL ? { ...request, ...DAILY_ATTENDANCE } : request;
  const date = new Date(input.date);
  const studentIds = [...new Set(input.marks.map((mark) => mark.studentId))];
  const students = await findStudentClasses(studentIds);
  if (students.length !== studentIds.length) throw badRequest("Some of these students weren't found");

  if (actor.role === "teacher") {
    const teacher = await findTeacher(actor.userId);
    if (!teacher) throw forbidden();
    const classes = new Map(students.map((student) => [`${student.branch}|${student.year}|${student.section}`, student]));
    for (const { branch, year, section } of classes.values()) {
      const allowed =
        branch &&
        year &&
        section &&
        (IS_SCHOOL
          ? await isMentorOf(actor.userId, { branch, year, section })
          : await canMarkAttendance(teacher, { branch, year, section }, input.subject, date, input.period));
      if (!allowed) {
        if (IS_SCHOOL) throw forbidden("Only the class teacher can take this class's attendance");
        throw forbidden("You can only take attendance for your own classes and subjects, or a class you're covering");
      }
    }
  }

  const slot = { subject: input.subject, date, period: input.period };
  const when = IS_SCHOOL
    ? `the daily register on ${date.toDateString()}`
    : `${input.subject}, period ${input.period} on ${date.toDateString()}`;

  // Read before saving, so saving the same register again doesn't alert parents twice.
  const absentBefore = await alreadyAbsent(studentIds, slot);

  if (input.bulk) {
    await upsertAttendance(input.marks, slot, actor.userId);
    await logAudit(actor, "update", "Attendance", `Marked attendance for ${input.marks.length} student(s) in ${when}`);
    await alertParentsOfAbsence(actor, input.marks, slot, absentBefore);
    return { success: true, count: input.marks.length };
  }

  const record = await upsertOneAttendance(input.marks[0], slot, actor.userId);
  await logAudit(
    actor,
    "update",
    "Attendance",
    `Marked ${record.status} for student ${record.studentId.toString()} in ${when}`,
    record._id.toString()
  );
  await alertParentsOfAbsence(actor, input.marks.slice(0, 1), slot, absentBefore);
  return serializeAttendance(record);
}

/** Admin correction of a single saved record. */
export async function correctRecord(actor: JwtPayload, id: string, status: "present" | "absent") {
  const record = await correctAttendance(id, status, actor.userId);
  if (!record) throw notFound("Attendance record not found");
  await logAudit(
    actor,
    "update",
    "Attendance",
    `Corrected attendance to ${record.status} for student ${record.studentId.toString()} in ${record.subject} on ${new Date(record.date).toDateString()}`,
    record._id.toString()
  );
  const { period: _period, ...rest } = serializeAttendance(record);
  return rest;
}
