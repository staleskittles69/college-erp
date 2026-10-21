import { NextRequest, NextResponse } from "next/server";
import connectDB from "@/lib/db";
import User from "@/models/User";
import Teacher from "@/models/Teacher";
import { getAuth, requireAdmin } from "@/lib/api-auth";
import { generateRandomPassword, hashPassword, validatePasswordStrength } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { toIdString } from "@/lib/utils";
import { addUserToGroupConversation } from "@/lib/messaging";
import { reportError } from "@/lib/reportError";

export async function GET(request: NextRequest) {
  try {
    const payload = await getAuth(request);
    if (!payload) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!requireAdmin(payload)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    await connectDB();

    const { searchParams } = new URL(request.url);
    const department = searchParams.get("department");
    const filter: Record<string, unknown> = {};
    if (department) filter.department = department;

    const teachers = await Teacher.find(filter)
      .populate("userId", "email")
      .sort({ name: 1 })
      .lean();

    return NextResponse.json(
      teachers.map((teacher) => ({
        id: toIdString(teacher._id),
        name: teacher.name,
        email: (teacher.userId as { email?: string })?.email ?? "",
        department: teacher.department,
        teaching: teacher.teaching ?? [],
      }))
    );
  } catch (error) {
    reportError("Teachers GET error", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const payload = await getAuth(request);
    if (!payload) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!requireAdmin(payload)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const body = await request.json();
    const { name, email, password, department } = body;

    if (!name || !email || !department) {
      return NextResponse.json(
        { error: "Missing required fields: name, email, department" },
        { status: 400 }
      );
    }

    // No password given → generate one. Either way the teacher must replace it on first login.
    const plainPassword = password || generateRandomPassword();
    const passwordError = validatePasswordStrength(plainPassword, [String(email), String(name)]);
    if (passwordError) {
      return NextResponse.json({ error: passwordError }, { status: 400 });
    }

    // Login lowercases what's typed, so store emails lowercased too.
    const normalizedEmail = String(email).trim().toLowerCase();

    await connectDB();

    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return NextResponse.json({ error: "Email already registered" }, { status: 400 });
    }

    const hashedPassword = await hashPassword(plainPassword);
    const user = await User.create({
      name,
      email: normalizedEmail,
      password: hashedPassword,
      role: "teacher",
      mustChangePassword: true,
    });

    const teacher = await Teacher.create({
      userId: user._id,
      name,
      employeeId: `EMP${Date.now()}`,
      department,
      teaching: [],
    });

    await logAudit(
      payload,
      "create",
      "Teacher",
      `Created teacher ${teacher.name} (${teacher.department})`,
      teacher._id.toString()
    );

    try {
      await addUserToGroupConversation(user._id.toString(), name, "teacher");
    } catch (error) {
      // The All Staff group self-heals on next read (getOrCreateStaffGroupConversation) —
      // never let this block teacher creation.
      reportError("Failed to add new teacher to staff group conversation", error);
    }

    return NextResponse.json({
      id: teacher._id.toString(),
      name: teacher.name,
      email: user.email,
      department: teacher.department,
      teaching: [],
      plainPassword,
    });
  } catch (error) {
    reportError("Teachers POST error", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
