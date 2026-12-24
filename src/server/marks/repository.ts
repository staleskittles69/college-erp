import Marks, { IMarks } from "@/models/Marks";
import { BACKLOG_FAIL_THRESHOLD_PCT } from "@/lib/academics";
import { toIdString } from "@/lib/utils";
import { academicStartYear } from "@/lib/utils/rollNumber";
import { IS_SCHOOL } from "@/shared/institution";

// Marks.studentId is the student's *User* id.

/** Schools start fresh each April, so everyday screens only count this year's marks. */
const thisYear = () => (IS_SCHOOL ? { academicYear: academicStartYear() } : {});

interface MarkDoc {
  _id: unknown;
  studentId: { toString(): string };
  subject: string;
  examType: string;
  obtained: number;
  max: number;
  academicYear?: number;
  term?: 1 | 2;
}

export function serializeMark(record: MarkDoc) {
  return {
    id: toIdString(record._id),
    studentId: record.studentId.toString(),
    subject: record.subject,
    examType: record.examType,
    obtained: record.obtained,
    max: record.max,
    ...(record.term ? { term: record.term } : {}),
  };
}

export async function findMarksForStudent(studentUserId: string) {
  const records = await Marks.find({ studentId: studentUserId, ...thisYear() }).sort({ subject: 1 }).lean<MarkDoc[]>();
  return records.map(serializeMark);
}

export async function createMark(input: { studentId: string; subject: string; examType: string; obtained: number; max: number; academicYear?: number; term?: 1 | 2 }) {
  return serializeMark(await Marks.create(input));
}

export async function deleteMark(id: string) {
  const deleted = await Marks.findByIdAndDelete(id).lean<MarkDoc>();
  return deleted ? serializeMark(deleted) : null;
}

export interface BacklogRow {
  studentId: string;
  name: string;
  rollNo: string;
  branch: string;
  year: number;
  section: string;
  backlogCount: number;
  backlogSubjects: { subject: string; pct: number }[];
}

/** Students ranked by number of failed subjects (below BACKLOG_FAIL_THRESHOLD_PCT overall), most first. */
export function findBacklogs() {
  return Marks.aggregate<BacklogRow>([
    ...(IS_SCHOOL ? [{ $match: thisYear() }] : []),
    {
      $group: {
        _id: { studentId: "$studentId", subject: "$subject" },
        totalObtained: { $sum: "$obtained" },
        totalMax: { $sum: "$max" },
      },
    },
    {
      $project: {
        studentId: "$_id.studentId",
        subject: "$_id.subject",
        pct: { $multiply: [{ $divide: ["$totalObtained", "$totalMax"] }, 100] },
      },
    },
    {
      $addFields: {
        isBacklog: { $lt: ["$pct", BACKLOG_FAIL_THRESHOLD_PCT] },
      },
    },
    {
      $group: {
        _id: "$studentId",
        backlogCount: { $sum: { $cond: ["$isBacklog", 1, 0] } },
        backlogSubjects: {
          $push: {
            $cond: ["$isBacklog", { subject: "$subject", pct: { $round: ["$pct", 1] } }, "$$REMOVE"],
          },
        },
      },
    },
    { $match: { backlogCount: { $gt: 0 } } },
    {
      $lookup: {
        from: "users",
        localField: "_id",
        foreignField: "_id",
        as: "user",
      },
    },
    { $unwind: "$user" },
    { $match: { "user.role": "student" } },
    {
      $lookup: {
        from: "students",
        localField: "_id",
        foreignField: "userId",
        as: "studentDoc",
      },
    },
    { $unwind: { path: "$studentDoc", preserveNullAndEmptyArrays: true } },
    {
      $project: {
        _id: 0,
        studentId: { $toString: "$_id" },
        name: "$user.name",
        rollNo: { $ifNull: ["$studentDoc.rollNo", ""] },
        branch: "$user.branch",
        year: "$user.year",
        section: "$user.section",
        backlogCount: 1,
        backlogSubjects: 1,
      },
    },
    { $sort: { backlogCount: -1, name: 1 } },
  ]);
}

/** Subject, exam and score of every mark for one student, for summarizeMarks(). */
export function marksForProgress(studentUserId: string) {
  return Marks.find({ studentId: studentUserId, ...thisYear() }).select("subject examType obtained max").lean<IMarks[]>();
}
