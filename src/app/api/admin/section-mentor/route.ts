import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import connectDB from "@/lib/db";
import GatePass from "@/models/GatePass";
import SectionMentor, { ISectionMentor } from "@/models/SectionMentor";
import Teacher, { ITeacher } from "@/models/Teacher";
import { getAuth, requireAdmin } from "@/lib/api-auth";
import { logAudit } from "@/lib/audit";
import { BRANCHES, YEARS } from "@/lib/academics";
import { reportError } from "@/lib/reportError";

const SECTION_FORMAT = /^Section \d{1,2}$/;

function parseSection(input: { branch: unknown; year: unknown; section: unknown }) {
  const branch = typeof input.branch === "string" ? input.branch.toUpperCase() : "";
  const year = Number(input.year);
  const section = typeof input.section === "string" ? input.section.trim() : "";
  if (!BRANCHES.includes(branch) || !YEARS.includes(year) || !SECTION_FORMAT.test(section)) return null;
  return { branch, year, section };
}

// GET /api/admin/section-mentor?branch=CSE&year=1&section=Section%201 — who mentors that section, if anyone.
export async function GET(request: NextRequest) {
  try {
    const payload = await getAuth(request);
    if (!payload || !requireAdmin(payload)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const params = new URL(request.url).searchParams;
    const target = parseSection({ branch: params.get("branch"), year: params.get("year"), section: params.get("section") });
    if (!target) return NextResponse.json({ error: "Invalid section" }, { status: 400 });

    await connectDB();

    const mentor = await SectionMentor.findOne(target).lean<ISectionMentor>();
    const teacher = mentor
      ? await Teacher.findOne({ userId: mentor.teacherUserId }).select("_id").lean<Pick<ITeacher, "_id">>()
      : null;

    return NextResponse.json({
      mentor: mentor ? { teacherId: teacher?._id.toString() ?? null, name: mentor.teacherName } : null,
    });
  } catch (error) {
    reportError("admin/section-mentor GET error", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PUT /api/admin/section-mentor { branch, year, section, teacherId | null } — set (or clear) the section's mentor.
// Requests still waiting for a mentor move to the new one.
export async function PUT(request: NextRequest) {
  try {
    const payload = await getAuth(request);
    if (!payload || !requireAdmin(payload)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const target = parseSection({ branch: body?.branch, year: body?.year, section: body?.section });
    if (!target) return NextResponse.json({ error: "Invalid section" }, { status: 400 });

    const label = `${target.branch} Year ${target.year} ${target.section}`;
    await connectDB();

    if (body?.teacherId === null) {
      await SectionMentor.deleteOne(target);
      await logAudit(payload, "delete", "SectionMentor", `Removed the mentor of ${label}`);
      return NextResponse.json({ mentor: null });
    }

    if (typeof body?.teacherId !== "string" || !mongoose.Types.ObjectId.isValid(body.teacherId)) {
      return NextResponse.json({ error: "Invalid teacher" }, { status: 400 });
    }
    const teacher = await Teacher.findById(body.teacherId).select("userId name").lean<Pick<ITeacher, "_id" | "userId" | "name">>();
    if (!teacher) return NextResponse.json({ error: "Teacher not found" }, { status: 404 });

    await SectionMentor.findOneAndUpdate(
      target,
      { ...target, teacherUserId: teacher.userId, teacherName: teacher.name },
      { upsert: true }
    );
    await GatePass.updateMany(
      { ...target, status: "pending_mentor" },
      { mentorUserId: teacher.userId, mentorName: teacher.name }
    );

    await logAudit(payload, "update", "SectionMentor", `Set ${teacher.name} as mentor of ${label}`, teacher._id.toString());

    return NextResponse.json({ mentor: { teacherId: teacher._id.toString(), name: teacher.name } });
  } catch (error) {
    reportError("admin/section-mentor PUT error", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
