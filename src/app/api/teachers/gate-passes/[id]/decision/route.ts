import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import connectDB from "@/lib/db";
import GatePass, { IGatePass } from "@/models/GatePass";
import User, { IUser } from "@/models/User";
import { getAuth } from "@/lib/api-auth";
import { logAudit } from "@/server/audit/log";
import { notifyUsers } from "@/server/notifications/notify";
import { displayStatus, formatLeaveTime, formatPassDate, GATE_PASS_NOTE_MAX_LENGTH, nextStatus } from "@/lib/gatePass";
import { adminUserIds, isSectionMentor, serializeGatePass } from "@/server/gatePasses/records";
import { reportError } from "@/lib/reportError";

// POST /api/teachers/gate-passes/[id]/decision { action: "approve" | "reject", parentConfirmed, note }
// The section's mentor approves (after phoning the parent) or rejects a request. Approved requests go on to the admin.
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const payload = await getAuth(request);
    if (!payload || payload.role !== "teacher") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }

    const body = await request.json().catch(() => ({}));
    const action = body?.action;
    const note = typeof body?.note === "string" ? body.note.trim() : "";
    if (action !== "approve" && action !== "reject") {
      return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }
    if (action === "approve" && body?.parentConfirmed !== true) {
      return NextResponse.json({ error: "Please confirm you've spoken to the parent or guardian." }, { status: 400 });
    }
    if (action === "reject" && note.length < 3) {
      return NextResponse.json({ error: "Please give the student a reason." }, { status: 400 });
    }
    if (note.length > GATE_PASS_NOTE_MAX_LENGTH) {
      return NextResponse.json({ error: `Note must be ${GATE_PASS_NOTE_MAX_LENGTH} characters or fewer.` }, { status: 400 });
    }

    await connectDB();

    const pass = await GatePass.findById(id).lean<IGatePass>();
    if (!pass) return NextResponse.json({ error: "Request not found" }, { status: 404 });
    if (!(await isSectionMentor(payload.userId, pass))) {
      return NextResponse.json({ error: "You're not the mentor for this student's section." }, { status: 403 });
    }

    const now = new Date();
    const status = nextStatus("mentor", action, pass.status);
    if (!status || displayStatus(pass, now) === "expired") {
      return NextResponse.json({ error: "This request has already been decided or has expired." }, { status: 409 });
    }

    const mentor = await User.findById(payload.userId).select("name").lean<Pick<IUser, "name">>();
    const mentorName = mentor?.name ?? "Mentor";

    // Only goes through if it's still waiting for the mentor, so two quick clicks can't both count.
    const updated = await GatePass.findOneAndUpdate(
      { _id: id, status: "pending_mentor" },
      {
        status,
        mentorDecision: {
          approved: action === "approve",
          userId: payload.userId,
          name: mentorName,
          at: now,
          note: note || undefined,
          parentConfirmed: action === "approve",
        },
      },
      { new: true }
    ).lean<IGatePass>();
    if (!updated) {
      return NextResponse.json({ error: "This request has already been decided." }, { status: 409 });
    }

    const when = `${formatPassDate(pass.date)}, ${formatLeaveTime(pass.leaveTime)}`;
    if (action === "approve") {
      await notifyUsers({
        recipientUserIds: await adminUserIds(),
        type: "gate_pass_request",
        actorUserId: payload.userId,
        actorName: mentorName,
        title: `Gate pass for ${pass.studentName} needs your approval`,
        preview: `${pass.rollNo} · ${when} · approved by mentor ${mentorName}`,
        link: "/admin/permissions",
      });
    }
    await notifyUsers({
      recipientUserIds: [pass.userId.toString()],
      type: "gate_pass_decision",
      actorUserId: payload.userId,
      actorName: mentorName,
      title: action === "approve" ? "Your mentor approved your gate pass" : "Your gate pass request was rejected",
      preview: action === "approve" ? `${when}. Now waiting for the admin.` : `${when}. ${note}`,
      link: "/student/gate-pass",
    });

    await logAudit(
      payload,
      "update",
      "GatePass",
      `${action === "approve" ? "Approved (parent confirmed)" : "Rejected"} gate pass request from ${pass.studentName} (${pass.rollNo}) for ${when}${note ? `: ${note}` : ""}`,
      id
    );

    return NextResponse.json({ pass: serializeGatePass(updated, now) });
  } catch (error) {
    reportError("teachers/gate-passes decision error", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
