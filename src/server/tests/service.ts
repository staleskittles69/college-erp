import mongoose from "mongoose";
import type { JwtPayload } from "@/lib/jwt";
import { canModifyOwned } from "@/lib/ownership";
import { collegeDateISO } from "@/lib/utils";
import { logAudit } from "@/server/audit/log";
import { NOT_YOUR_CLASS, mayTargetClass } from "@/server/teachers/access";
import { findUserPlacement } from "@/server/students/repository";
import { deleteUploadIfUnused } from "@/server/uploads/cleanup";
import { sendUpload } from "@/server/uploads/serve";
import { isOwnUploadUrl } from "@/lib/uploads";
import { badRequest, forbidden, notFound } from "@/server/http/errors";
import { TestFields, createSeries, createTest, deleteSeries, deleteTest, findTest, findTests, serializeTest, updateTest } from "./repository";

const classOf = (fields: Pick<TestFields, "branch" | "semester" | "section">) => ({
  branch: fields.branch,
  year: fields.semester,
  section: fields.section,
});

/** Students see their own class's tests; staff filter by branch / year. */
export async function listTests(actor: JwtPayload, query: { branch?: string; semester?: number; upcoming?: boolean }) {
  const filter: { branch?: string; semester?: number; date?: { $gte: Date } } = {};
  if (actor.role === "student") {
    const placement = await findUserPlacement(actor.userId);
    if (placement?.branch && placement.year) {
      filter.branch = placement.branch;
      filter.semester = placement.year;
    }
  } else {
    if (query.branch) filter.branch = query.branch;
    if (query.semester != null) filter.semester = query.semester;
  }
  // Tests are stored at midnight of their date, so "upcoming" starts at today (in India).
  if (query.upcoming) filter.date = { $gte: new Date(collegeDateISO()) };
  return findTests(filter);
}

export async function getTest(id: string) {
  const test = await findTest(id);
  if (!test) throw notFound("Test not found");
  return { _id: test._id.toString(), subject: test.subject, title: test.title, date: test.date, maxMarks: test.maxMarks, createdAt: test.createdAt };
}

/** The attached file. Students get only their own class's, staff any, as in listTests(). */
export async function openTestFile(actor: JwtPayload, id: string) {
  const test = await findTest(id);
  if (!test) throw notFound("Test not found");
  if (actor.role === "student") {
    const placement = await findUserPlacement(actor.userId);
    if (!placement?.branch || placement.branch !== test.branch || placement.year !== test.semester) throw forbidden();
  }
  return sendUpload(test.attachmentUrl, test.attachmentName);
}

export async function scheduleTest(actor: JwtPayload, fields: TestFields, attachment: { url: string | null; name: string | null }) {
  if (!(await mayTargetClass(actor, classOf(fields)))) throw forbidden(NOT_YOUR_CLASS);
  // Attaching a file lets the class open it, so it must be the sender's own upload.
  if (attachment.url && !isOwnUploadUrl(attachment.url, actor.userId)) throw badRequest("Attachment must be a file you uploaded");
  const test = await createTest({ ...fields, attachmentUrl: attachment.url, attachmentName: attachment.name, createdBy: actor.userId });
  await logAudit(actor, "create", "Test", `Created test "${test.title}" (${test.subject})`, test._id.toString());
  const { seriesId: _seriesId, seriesLabel: _seriesLabel, createdBy: _createdBy, ...rest } = serializeTest(test);
  return rest;
}

/** Schedules several tests at once (e.g. 4 consecutive mid-exams) as one linked series, audited once. */
export async function scheduleSeries(actor: JwtPayload, seriesLabel: string, testType: string, rows: TestFields[]) {
  const { branch, semester } = rows[0];
  if (!(await mayTargetClass(actor, { branch, year: semester }))) throw forbidden(NOT_YOUR_CLASS);

  const seriesId = new mongoose.Types.ObjectId();
  const created = await createSeries(rows.map((row) => ({ ...row, seriesId, seriesLabel, createdBy: actor.userId })));
  await logAudit(actor, "create", "Test", `Scheduled series "${seriesLabel}" with ${created.length} tests (${branch}, ${testType})`, seriesId.toString());
  return {
    success: true,
    count: created.length,
    seriesId: seriesId.toString(),
    tests: created.map((test) => {
      const { attachmentUrl: _url, attachmentName: _name, createdBy: _createdBy, ...rest } = serializeTest(test);
      return rest;
    }),
  };
}

export async function editTest(actor: JwtPayload, id: string, fields: TestFields) {
  const existing = await findTest(id);
  if (!existing) throw notFound("Test not found");
  if (!canModifyOwned(actor, existing.createdBy)) throw forbidden();

  // Moving a test to another class is checked like creating one. Leaving the class as it is is
  // always allowed, so a teacher can still fix a typo after being moved off that class.
  const classChanged =
    fields.branch !== (existing.branch || null) || fields.semester !== (existing.semester ?? null) || fields.section !== (existing.section || null);
  if (classChanged && !(await mayTargetClass(actor, classOf(fields)))) throw forbidden(NOT_YOUR_CLASS);

  const updated = await updateTest(id, fields);
  if (!updated) throw notFound("Test not found");
  await logAudit(actor, "update", "Test", `Updated test "${updated.title}" (${updated.subject})`, id);
  const { attachmentUrl: _url, attachmentName: _name, seriesId: _seriesId, seriesLabel: _label, createdBy: _createdBy, ...rest } = serializeTest(updated);
  return rest;
}

export async function removeTest(actor: JwtPayload, id: string) {
  const existing = await findTest(id);
  if (!existing) throw notFound("Test not found");
  if (!canModifyOwned(actor, existing.createdBy)) throw forbidden();

  const deleted = await deleteTest(id);
  if (!deleted) throw notFound("Test not found");
  if (deleted.createdBy) await deleteUploadIfUnused(deleted.attachmentUrl, deleted.createdBy.toString());
  await logAudit(actor, "delete", "Test", `Deleted test "${deleted.title}" (${deleted.subject})`, id);
  return { success: true };
}

export async function removeSeries(actor: JwtPayload, seriesId: string) {
  const { deletedCount, attachments } = await deleteSeries(seriesId);
  if (deletedCount === 0) throw notFound("Series not found");
  for (const { attachmentUrl, createdBy } of attachments) {
    if (createdBy) await deleteUploadIfUnused(attachmentUrl, createdBy.toString());
  }
  await logAudit(actor, "delete", "Test", `Deleted test series (${deletedCount} tests)`, seriesId);
  return { success: true, deletedCount };
}
