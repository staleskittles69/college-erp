import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import connectDB from "@/lib/db";
import GatePass, { IGatePass } from "@/models/GatePass";
import Student, { IStudent } from "@/models/Student";
import User, { IUser } from "@/models/User";
import { getAuth, requireAdmin } from "@/lib/api-auth";
import { logAudit } from "@/server/audit/log";
import { notifyUsers } from "@/server/notifications/notify";
import { collegeDateISO } from "@/lib/utils";
import { collegeTime, GATE_PASS_REASON_MAX_LENGTH } from "@/lib/gatePass";
import { newGatePassSecret } from "@/server/gatePasses/code";
import { approvedThisMonth, parentContacts, serializeGatePass } from "@/server/gatePasses/records";
import { reportError } from "@/lib/reportError";

// A second emergency pass for the same student this soon is almost certainly a double click.
const DUPLICATE_WINDOW_MS = 60 * 1000;

type View = "waiting" | "mentor" | "today";

// GET /api/admin/gate-passes?view=waiting|mentor|today — waiting for the admin, still waiting for a mentor,
//   or approved for today. Every view also returns both pending counts, for the tab badges.
// GET /api/admin/gate-passes?studentId=<User id> — that student's whole history, with counts.
export async function GET(request: NextRequest) {
  try {
    const payload = await getAuth(request);
    if (!payload || !requireAdmin(payload)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await connectDB();

    const params = new URL(request.url).searchParams;
    const today = collegeDateISO();
    const now = new Date();
    const studentId = params.get("studentId");

    if (studentId) {
      if (!mongoose.Types.ObjectId.isValid(studentId)) {
        return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
      }
      const [total, month, passes] = await Promise.all([
        GatePass.countDocuments({ userId: studentId, status: "approved" }),
        approvedThisMonth([studentId], today),
        GatePass.find({ userId: studentId }).sort({ date: -1, createdAt: -1 }).limit(500).lean<IGatePass[]>(),
      ]);
      return NextResponse.json({
        total,
        thisMonth: month.get(studentId) ?? 0,
        passes: passes.map((pass) => serializeGatePass(pass, now)),
      });
    }

    const filters: Record<View, Record<string, unknown>> = {
      waiting: { status: "pending_admin", date: { $gte: today } },
      mentor: { status: "pending_mentor", date: { $gte: today } },
      today: { status: "approved", date: today },
    };
    const requested = params.get("view");
    const view: View = requested === "mentor" || requested === "today" ? requested : "waiting";

    const [passes, waitingCount, mentorCount] = await Promise.all([
      GatePass.find(filters[view]).sort({ date: 1, leaveTime: 1 }).limit(200).lean<IGatePass[]>(),
      GatePass.countDocuments(filters.waiting),
      GatePass.countDocuments(filters.mentor),
    ]);

    const userIds = [...new Set(passes.map((pass) => pass.userId.toString()))];
    const [contacts, monthCounts] =
      view === "today"
        ? [new Map(), new Map()]
        : await Promise.all([parentContacts(userIds), approvedThisMonth(userIds, today)]);

    return NextResponse.json({
      waitingCount,
      mentorCount,
      passes: passes.map((pass) => ({
        ...serializeGatePass(pass, now),
        contacts: contacts.get(pass.userId.toString()) ?? [],
        approvedThisMonth: monthCounts.get(pass.userId.toString()) ?? 0,
      })),
    });
  } catch (error) {
    reportError("admin/gate-passes GET error", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/admin/gate-passes { studentId, reason? } — emergency: issue an approved pass for right now,
// without the student asking or the mentor step.
export async function POST(request: NextRequest) {
  try {
    const payload = await getAuth(request);
    if (!payload || !requireAdmin(payload)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const studentId = body?.studentId;
    const reason = typeof body?.reason === "string" ? body.reason.trim() : "";

    if (typeof studentId !== "string" || !mongoose.Types.ObjectId.isValid(studentId)) {
      return NextResponse.json({ error: "Invalid student" }, { status: 400 });
    }
    if (reason.length > GATE_PASS_REASON_MAX_LENGTH) {
      return NextResponse.json(
        { error: `Reason must be ${GATE_PASS_REASON_MAX_LENGTH} characters or fewer` },
        { status: 400 }
      );
    }

    await connectDB();

    const [user, student, admin] = await Promise.all([
      User.findOne({ _id: studentId, role: "student" })
        .select("name branch year section")
        .lean<Pick<IUser, "name" | "branch" | "year" | "section">>(),
      Student.findOne({ userId: studentId }).select("rollNo").lean<Pick<IStudent, "rollNo">>(),
      User.findById(payload.userId).select("name").lean<Pick<IUser, "name">>(),
    ]);
    if (!user || !student) {
      return NextResponse.json({ error: "Student not found" }, { status: 404 });
    }

    const recent = await GatePass.exists({
      userId: studentId,
      source: "admin_direct",
      createdAt: { $gte: new Date(Date.now() - DUPLICATE_WINDOW_MS) },
    });
    if (recent) {
      return NextResponse.json({ error: "Already issued for this student a moment ago." }, { status: 409 });
    }

    const now = new Date();
    const adminName = admin?.name ?? "Admin";
    const pass = await GatePass.create({
      userId: studentId,
      rollNo: student.rollNo,
      studentName: user.name,
      branch: user.branch ?? "",
      year: user.year ?? 0,
      section: user.section ?? "",
      date: collegeDateISO(now),
      leaveTime: collegeTime(now),
      reason,
      status: "approved",
      source: "admin_direct",
      adminDecision: { approved: true, userId: payload.userId, name: adminName, at: now },
      qrSecret: newGatePassSecret(),
    });
    const total = await GatePass.countDocuments({ userId: studentId, status: "approved" });

    await notifyUsers({
      recipientUserIds: [studentId],
      type: "gate_pass_decision",
      actorUserId: payload.userId,
      actorName: adminName,
      title: "You've been given a gate pass for today",
      preview: reason || "Open it to show at the gate.",
      link: "/student/gate-pass",
    });

    await logAudit(
      payload,
      "create",
      "GatePass",
      `Issued an emergency gate pass to ${user.name} (${student.rollNo})${reason ? `: ${reason}` : ""}`,
      pass._id.toString()
    );

    return NextResponse.json({ pass: serializeGatePass(pass.toObject(), now), total }, { status: 201 });
  } catch (error) {
    reportError("admin/gate-passes POST error", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
