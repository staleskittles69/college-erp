import mongoose from "mongoose";
import Test, { ITest } from "@/models/Test";
import { toIdString } from "@/lib/utils";

// Tests double as assignments: teachers post either from their Assignments page. Test.semester holds
// the class *year* (1-4), like Timetable.semester.

export interface TestFields {
  subject: string;
  title: string;
  date: Date;
  branch: string | null;
  semester: number | null;
  section: string | null;
  testType: string | null;
  maxMarks: number | null;
  dueTime: string | null;
  notes: string | null;
}

export function serializeTest(test: ITest) {
  return {
    _id: toIdString(test._id),
    subject: test.subject,
    title: test.title,
    date: test.date,
    branch: test.branch,
    semester: test.semester,
    section: test.section,
    testType: test.testType,
    maxMarks: test.maxMarks,
    dueTime: test.dueTime,
    notes: test.notes,
    attachmentUrl: test.attachmentUrl ? `/api/tests/${toIdString(test._id)}/file` : null,
    attachmentName: test.attachmentName,
    seriesId: test.seriesId ? toIdString(test.seriesId) : null,
    seriesLabel: test.seriesLabel,
    createdBy: test.createdBy ? toIdString(test.createdBy) : null,
  };
}

/** Tests/assignments this user created that are due today or later. */
export function countUpcomingTestsBy(userId: string, today: Date) {
  return Test.countDocuments({ createdBy: userId, date: { $gte: today } });
}

export async function findTests(filter: { branch?: string; semester?: number; date?: { $gte: Date } }) {
  const tests = await Test.find(filter).sort({ date: 1 }).lean<ITest[]>();
  return tests.map(serializeTest);
}

export function findTest(id: string) {
  return Test.findById(id).lean<ITest>();
}

export async function createTest(fields: TestFields & { attachmentUrl: string | null; attachmentName: string | null; createdBy: string }) {
  return Test.create(fields);
}

export function createSeries(rows: Array<TestFields & { seriesId: mongoose.Types.ObjectId; seriesLabel: string; createdBy: string }>) {
  return Test.insertMany(rows);
}

export function updateTest(id: string, fields: TestFields) {
  return Test.findByIdAndUpdate(id, fields, { returnDocument: "after" }).lean<ITest>();
}

export function deleteTest(id: string) {
  return Test.findByIdAndDelete(id).lean<ITest>();
}

/** Deletes a whole series; returns the attachments it had so they can be cleaned up. */
export async function deleteSeries(seriesId: string) {
  const attachments = await Test.find({ seriesId, attachmentUrl: { $ne: null } })
    .select("attachmentUrl createdBy")
    .lean<{ attachmentUrl: string; createdBy?: mongoose.Types.ObjectId }[]>();
  const { deletedCount } = await Test.deleteMany({ seriesId });
  return { deletedCount, attachments };
}
