import { termDates } from "@/lib/terms";
import { academicStartYear } from "@/lib/utils/rollNumber";
import { IS_SCHOOL } from "@/shared/institution";
import Attendance, { IAttendance } from "@/models/Attendance";
import User from "@/models/User";
import { LOW_ATTENDANCE_THRESHOLD_PCT } from "@/lib/academics";
import { toIdString } from "@/lib/utils";

// Attendance.studentId is the student's *User* id (not the Student document's id).

export interface AttendanceFilter {
  studentId?: string | { $in: string[] };
  subject?: string;
  period?: number;
  date?: { $gte?: Date; $lte?: Date };
}

export function serializeAttendance(record: {
  _id: unknown;
  studentId: { toString(): string };
  subject: string;
  date: Date;
  period?: number | null;
  status: string;
}) {
  return {
    _id: toIdString(record._id),
    studentId: record.studentId.toString(),
    subject: record.subject,
    date: record.date,
    period: record.period ?? null,
    status: record.status,
  };
}

export async function studentUserIdsInClass(cls: { branch?: string; year?: number; section?: string }) {
  const filter: Record<string, unknown> = { role: "student" };
  if (cls.branch) filter.branch = cls.branch;
  if (cls.year) filter.year = cls.year;
  if (cls.section) filter.section = cls.section;
  const users = await User.find(filter).select("_id").lean();
  return users.map((user) => toIdString(user._id));
}

export async function findAttendance(filter: AttendanceFilter) {
  const records = await Attendance.find(filter).sort({ date: -1 }).lean<Parameters<typeof serializeAttendance>[0][]>();
  return records.map(serializeAttendance);
}

/** branch/year/section of each of these student users; missing or non-student ids are left out. */
export function findStudentClasses(userIds: string[]) {
  return User.find({ _id: { $in: userIds }, role: "student" })
    .select("branch year section")
    .lean<Array<{ branch?: string; year?: number; section?: string }>>();
}

export interface AttendanceMark {
  studentId: string;
  status: "present" | "absent";
}

export async function upsertAttendance(
  marks: AttendanceMark[],
  slot: { subject: string; date: Date; period: number },
  markedBy: string
) {
  await Attendance.bulkWrite(
    marks.map((mark) => ({
      updateOne: {
        filter: { studentId: mark.studentId, subject: slot.subject, date: slot.date, period: slot.period },
        update: { $set: { studentId: mark.studentId, ...slot, status: mark.status, markedBy } },
        upsert: true,
      },
    }))
  );
}

export async function upsertOneAttendance(mark: AttendanceMark, slot: { subject: string; date: Date; period: number }, markedBy: string) {
  return Attendance.findOneAndUpdate(
    { studentId: mark.studentId, subject: slot.subject, date: slot.date, period: slot.period },
    { studentId: mark.studentId, ...slot, status: mark.status, markedBy },
    { upsert: true, returnDocument: "after" }
  );
}

export function correctAttendance(id: string, status: "present" | "absent", markedBy: string) {
  return Attendance.findByIdAndUpdate(id, { status, markedBy }, { returnDocument: "after" });
}

export interface LowAttendanceRow {
  studentId: string;
  name: string;
  rollNo: string;
  branch: string;
  year: number;
  section: string;
  present: number;
  total: number;
  pct: number;
}

/** Students whose overall attendance is below the threshold, worst first. */
/** Schools start fresh each April, so totals only count this school year's registers. */
const thisYear = () => (IS_SCHOOL ? { date: { $gte: termDates(academicStartYear(), 1).from } } : {});

export function findLowAttendance() {
  return Attendance.aggregate<LowAttendanceRow>([
    ...(IS_SCHOOL ? [{ $match: thisYear() }] : []),
    {
      $group: {
        _id: "$studentId",
        total: { $sum: 1 },
        present: { $sum: { $cond: [{ $eq: ["$status", "present"] }, 1, 0] } },
      },
    },
    { $addFields: { pct: { $multiply: [{ $divide: ["$present", "$total"] }, 100] } } },
    { $match: { pct: { $lt: LOW_ATTENDANCE_THRESHOLD_PCT } } },
    { $lookup: { from: "users", localField: "_id", foreignField: "_id", as: "user" } },
    { $unwind: "$user" },
    { $lookup: { from: "students", localField: "_id", foreignField: "userId", as: "studentDoc" } },
    { $unwind: "$studentDoc" },
    {
      $project: {
        _id: 0,
        studentId: { $toString: "$user._id" },
        // Class placement comes from User, which owns it (see models/User.ts).
        name: "$user.name",
        rollNo: "$studentDoc.rollNo",
        branch: "$user.branch",
        year: "$user.year",
        section: "$user.section",
        present: 1,
        total: 1,
        pct: { $round: ["$pct", 1] },
      },
    },
    { $sort: { pct: 1, name: 1 } },
  ]);
}

/** Subject + status of every record for one student, for summarizeAttendance(). */
export function attendanceForProgress(studentUserId: string) {
  return Attendance.find({ studentId: studentUserId, ...thisYear() }).select("subject status").lean<IAttendance[]>();
}
