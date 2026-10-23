import { NextRequest, NextResponse } from "next/server";
import connectDB from "@/lib/db";
import GatePass, { IGatePass } from "@/models/GatePass";
import Student, { IStudent } from "@/models/Student";
import User, { IUser } from "@/models/User";
import { getAuth } from "@/lib/api-auth";
import { limitWrites } from "@/lib/rateLimit";
import { notifyUsers } from "@/server/notifications/notify";
import { collegeDayStart } from "@/lib/utils";
import {
  formatLeaveTime,
  formatPassDate,
  GATE_PASS_MAX_REQUESTS_PER_DAY,
  OPEN_GATE_PASS_STATUSES,
  validateRequestInput,
} from "@/lib/gatePass";
import { newGatePassSecret } from "@/server/gatePasses/code";
import { getSectionMentor, serializeGatePass } from "@/server/gatePasses/records";
import { reportError } from "@/lib/reportError";

type StudentUser = Pick<IUser, "name" | "branch" | "year" | "section">;

// GET /api/gate-passes — the signed-in student's requests (newest first) and who their mentor is.
export async function GET(request: NextRequest) {
  try {
    const payload = await getAuth(request);
    if (!payload || payload.role !== "student") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await connectDB();

    const user = await User.findById(payload.userId).select("branch year section").lean<StudentUser>();
    const [mentor, passes] = await Promise.all([
      user?.branch && user.year && user.section ? getSectionMentor(user.branch, user.year, user.section) : null,
      GatePass.find({ userId: payload.userId }).sort({ date: -1, createdAt: -1 }).limit(50).lean<IGatePass[]>(),
    ]);

    const now = new Date();
    return NextResponse.json({
      mentor: mentor ? { name: mentor.teacherName } : null,
      passes: passes.map((pass) => serializeGatePass(pass, now)),
    });
  } catch (error) {
    reportError("gate-passes GET error", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/gate-passes { date, leaveTime, reason } — ask to leave campus. Goes to the section's mentor first.
export async function POST(request: NextRequest) {
  try {
    const payload = await getAuth(request);
    if (!payload || payload.role !== "student") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const limited = await limitWrites("request", payload.userId);
    if (limited) return limited;

    const body = await request.json().catch(() => ({}));
    const now = new Date();
    const invalid = validateRequestInput({ date: body?.date, leaveTime: body?.leaveTime, reason: body?.reason }, now);
    if (invalid) return NextResponse.json({ error: invalid }, { status: 400 });
    const date: string = body.date;
    const leaveTime: string = body.leaveTime;
    const reason: string = body.reason.trim();

    await connectDB();

    const [user, student] = await Promise.all([
      User.findById(payload.userId).select("name branch year section").lean<StudentUser>(),
      Student.findOne({ userId: payload.userId }).select("rollNo").lean<Pick<IStudent, "rollNo">>(),
    ]);
    if (!user?.branch || !user.year || !user.section || !student) {
      return NextResponse.json({ error: "Your student record is incomplete. Please contact the office." }, { status: 409 });
    }

    const mentor = await getSectionMentor(user.branch, user.year, user.section);
    if (!mentor) {
      return NextResponse.json(
        { error: "Your section doesn't have a mentor yet. Please contact the office." },
        { status: 409 }
      );
    }

    const [madeToday, sameDay] = await Promise.all([
      GatePass.countDocuments({ userId: payload.userId, source: "request", createdAt: { $gte: collegeDayStart(now) } }),
      GatePass.exists({ userId: payload.userId, date, status: { $in: OPEN_GATE_PASS_STATUSES } }),
    ]);
    if (madeToday >= GATE_PASS_MAX_REQUESTS_PER_DAY) {
      return NextResponse.json(
        { error: `You can send at most ${GATE_PASS_MAX_REQUESTS_PER_DAY} requests a day.` },
        { status: 429 }
      );
    }
    if (sameDay) {
      return NextResponse.json(
        { error: "You already have a request for that day. Cancel it first if you need to change it." },
        { status: 409 }
      );
    }

    const pass = await GatePass.create({
      userId: payload.userId,
      rollNo: student.rollNo,
      studentName: user.name,
      branch: user.branch,
      year: user.year,
      section: user.section,
      date,
      leaveTime,
      reason,
      status: "pending_mentor",
      source: "request",
      mentorUserId: mentor.teacherUserId,
      mentorName: mentor.teacherName,
      qrSecret: newGatePassSecret(),
    });

    await notifyUsers({
      recipientUserIds: [mentor.teacherUserId.toString()],
      type: "gate_pass_request",
      actorUserId: payload.userId,
      actorName: user.name,
      title: `Gate pass request from ${user.name}`,
      preview: `${formatPassDate(date)}, ${formatLeaveTime(leaveTime)}: ${reason}`,
      link: "/teachers/gate-passes",
    });

    return NextResponse.json({ pass: serializeGatePass(pass.toObject(), now) }, { status: 201 });
  } catch (error) {
    reportError("gate-passes POST error", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
