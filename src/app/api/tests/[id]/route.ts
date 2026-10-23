import { NextRequest, NextResponse } from "next/server";
import connectDB from "@/lib/db";
import Test from "@/models/Test";
import { getAuth } from "@/lib/api-auth";
import { canModifyOwned } from "@/lib/ownership";
import { logAudit } from "@/server/audit/log";
import { isValidTestTime } from "@/lib/utils";
import { NOT_YOUR_CLASS, mayTargetClass } from "@/server/teachers/access";
import { deleteUploadIfUnused } from "@/server/uploads/cleanup";
import mongoose from "mongoose";
import { reportError } from "@/lib/reportError";

/* ---------- GET TEST BY ID ---------- */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  const { id } = await context.params;

  try {
    const payload = await getAuth(request);
    if (!payload) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }

    await connectDB();

    const test = await Test.findById(id).lean<{
      _id: mongoose.Types.ObjectId;
      subject: string;
      title: string;
      date: Date;
      maxMarks: number;
      createdAt?: Date;
    }>();

    if (!test) {
      return NextResponse.json({ error: "Test not found" }, { status: 404 });
    }

    return NextResponse.json({
      _id: test._id.toString(),
      subject: test.subject,
      title: test.title,
      date: test.date,
      maxMarks: test.maxMarks,
      createdAt: test.createdAt,
    });
  } catch (error) {
    reportError("Test GET error", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

/* ---------- UPDATE TEST ---------- */
export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  const { id } = await context.params;

  try {
    const payload = await getAuth(request);

    if (!payload)
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    if (payload.role !== "admin" && payload.role !== "teacher")
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    if (!mongoose.Types.ObjectId.isValid(id))
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });

    const body = await request.json();
    const { subject, title, date, branch, semester, section, testType, maxMarks, dueTime, notes } = body;

    if (!subject || !title || !date) {
      return NextResponse.json(
        { error: "Missing required fields: subject, title, date" },
        { status: 400 }
      );
    }
    if (dueTime && !isValidTestTime(dueTime)) {
      return NextResponse.json(
        { error: "Time / Period must look like '10:00 AM' or 'Period 3'." },
        { status: 400 }
      );
    }

    await connectDB();

    const existing = await Test.findById(id).select("createdBy branch semester section").lean<{
      createdBy?: mongoose.Types.ObjectId;
      branch?: string | null;
      semester?: number | null;
      section?: string | null;
    }>();
    if (!existing)
      return NextResponse.json({ error: "Test not found" }, { status: 404 });
    if (!canModifyOwned(payload, existing.createdBy))
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    // Moving a test to another class is checked like creating one. Leaving the class as it is
    // is always allowed, so a teacher can still fix a typo after being moved off that class.
    const target = { branch: branch || null, year: semester != null ? Number(semester) : null, section: section || null };
    const classChanged =
      target.branch !== (existing.branch || null) ||
      target.year !== (existing.semester ?? null) ||
      target.section !== (existing.section || null);
    if (classChanged && !(await mayTargetClass(payload, target)))
      return NextResponse.json({ error: NOT_YOUR_CLASS }, { status: 403 });

    const updated = await Test.findByIdAndUpdate(
      id,
      {
        subject,
        title,
        date: new Date(date),
        branch: branch ?? null,
        semester: semester != null ? Number(semester) : null,
        section: section ?? null,
        testType: testType ?? null,
        maxMarks: maxMarks != null ? Number(maxMarks) : null,
        dueTime: dueTime ?? null,
        notes: notes ?? null,
      },
      { new: true }
    );

    if (!updated)
      return NextResponse.json({ error: "Test not found" }, { status: 404 });

    await logAudit(
      payload,
      "update",
      "Test",
      `Updated test "${updated.title}" (${updated.subject})`,
      updated._id.toString()
    );

    return NextResponse.json({
      _id: updated._id.toString(),
      subject: updated.subject,
      title: updated.title,
      date: updated.date,
      branch: updated.branch,
      semester: updated.semester,
      section: updated.section,
      testType: updated.testType,
      maxMarks: updated.maxMarks,
      dueTime: updated.dueTime,
      notes: updated.notes,
    });
  } catch (error) {
    reportError("Test PUT error", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

/* ---------- DELETE TEST ---------- */
export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  const { id } = await context.params;

  try {
    const payload = await getAuth(request);

    if (!payload)
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    if (payload.role !== "admin" && payload.role !== "teacher")
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    if (!mongoose.Types.ObjectId.isValid(id))
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });

    await connectDB();

    const existing = await Test.findById(id).select("createdBy").lean<{ createdBy?: mongoose.Types.ObjectId }>();
    if (!existing)
      return NextResponse.json({ error: "Test not found" }, { status: 404 });
    if (!canModifyOwned(payload, existing.createdBy))
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const deleted = await Test.findByIdAndDelete(id);

    if (!deleted)
      return NextResponse.json({ error: "Test not found" }, { status: 404 });

    if (deleted.createdBy) await deleteUploadIfUnused(deleted.attachmentUrl, deleted.createdBy.toString());

    await logAudit(
      payload,
      "delete",
      "Test",
      `Deleted test "${deleted.title}" (${deleted.subject})`,
      deleted._id.toString()
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    reportError("Test DELETE error", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}