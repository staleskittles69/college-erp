import { NextRequest, NextResponse } from "next/server";
import connectDB from "@/lib/db";
import User from "@/models/User";
import Student from "@/models/Student";
import { getAuth, requireAdmin } from "@/lib/api-auth";
import { endAllSessions } from "@/lib/sessions";
import { logAuthEvent } from "@/lib/authEvents";
import { hashPassword, validatePasswordStrength } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { deleteStudentRecords } from "@/lib/studentRecords";
import mongoose from "mongoose";
import { reportError } from "@/lib/reportError";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const payload = await getAuth(request);
    if (!payload) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }

    // Full admission record (Aadhaar, bank, caste, income): admins and the student themself only.
    // Teachers use /api/teachers/students/[id], which leaves those fields out.
    const isSelf = payload.role === "student" && payload.userId === id;
    if (!requireAdmin(payload) && !isSelf) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await connectDB();

    const student = await Student.findOne({ userId: id }).populate("userId", "email");
    if (!student) {
      return NextResponse.json({ error: "Student not found" }, { status: 404 });
    }

    return NextResponse.json({
      _id: student._id.toString(),
      userId: (student.userId as { _id: string })?.toString(),
      email: (student.userId as { email?: string })?.email,
      name: student.name,
      rollNo: student.rollNo,
      branch: student.branch,
      semester: student.semester,
      section: student.section,
      personalDetails: student.personalDetails ?? {},
      educationDetails: student.educationDetails ?? [],
      parentDetails: student.parentDetails ?? {},
      guardianDetails: student.guardianDetails ?? {},
    });
  } catch (error) {
    reportError("Student GET error", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const payload = await getAuth(request);
    if (!payload) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!requireAdmin(payload)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }

    const body = await request.json();
    const { name, rollNo, branch, semester, section, personalDetails, educationDetails, parentDetails, guardianDetails, newPassword } = body;

    if (newPassword != null) {
      const strengthError = validatePasswordStrength(newPassword);
      if (strengthError) return NextResponse.json({ error: strengthError }, { status: 400 });
    }

    await connectDB();

    const student = await Student.findOne({ userId: id });
    if (!student) {
      return NextResponse.json({ error: "Student not found" }, { status: 404 });
    }

    if (name != null) student.name = name;
    if (rollNo != null) student.rollNo = rollNo;
    if (branch != null) student.branch = branch;
    if (semester != null) student.semester = Number(semester);
    if (section != null) student.section = section;
    if (personalDetails != null) student.personalDetails = personalDetails;
    if (educationDetails != null) student.educationDetails = educationDetails;
    if (parentDetails != null) student.parentDetails = parentDetails;
    if (guardianDetails != null) student.guardianDetails = guardianDetails;
    await student.save();

    if (newPassword != null) {
      const hashedPassword = await hashPassword(newPassword);
      await User.findByIdAndUpdate(id, {
        password: hashedPassword,
        mustChangePassword: true,
        failedLoginAttempts: 0,
        lockUntil: null,
      });
      // Anyone logged in with the old password is signed out.
      await endAllSessions(id);
      await logAuthEvent(request, {
        type: "password_reset_by_admin",
        userId: id,
        userName: student.name,
        role: "student",
      });
    }

    await logAudit(
      payload,
      "update",
      "Student",
      `Updated student ${student.name} (${student.branch} sem ${student.semester}, roll ${student.rollNo})${newPassword != null ? " (password reset)" : ""}`,
      student._id.toString()
    );

    return NextResponse.json({
      _id: student._id.toString(),
      name: student.name,
      rollNo: student.rollNo,
      branch: student.branch,
      semester: student.semester,
      section: student.section,
      personalDetails: student.personalDetails ?? {},
      educationDetails: student.educationDetails ?? [],
      parentDetails: student.parentDetails ?? {},
      guardianDetails: student.guardianDetails ?? {},
    });
  } catch (error) {
    reportError("Student PATCH error", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const payload = await getAuth(request);
    if (!payload) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!requireAdmin(payload)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }

    await connectDB();

    const student = await Student.findOne({ userId: id });
    if (!student) {
      return NextResponse.json({ error: "Student not found" }, { status: 404 });
    }

    // Sign them out first so they can't book anything mid-delete, and clear their records before the
    // account itself: if a step fails, the student is still there and the delete can just be retried.
    await endAllSessions(id);
    await deleteStudentRecords(id);
    await User.findByIdAndDelete(id);
    await Student.findByIdAndDelete(student._id);

    await logAudit(
      payload,
      "delete",
      "Student",
      `Deleted student ${student.name} (${student.branch} sem ${student.semester}, roll ${student.rollNo}) with their attendance, marks, fees and bookings`,
      student._id.toString()
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    reportError("Student DELETE error", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
