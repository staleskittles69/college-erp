import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import connectDB from "@/lib/db";
import GatePass, { IGatePass } from "@/models/GatePass";
import User, { IUser } from "@/models/User";
import { getAuth, requireAdmin } from "@/lib/api-auth";
import { logAudit } from "@/server/audit/log";
import { notifyUsers } from "@/server/notifications/notify";
import { displayStatus, formatLeaveTime, formatPassDate, GATE_PASS_NOTE_MAX_LENGTH, nextStatus } from "@/lib/gatePass";
import { serializeGatePass } from "@/server/gatePasses/records";
import { reportError } from "@/lib/reportError";

// POST /api/admin/gate-passes/[id]/decision { action: "approve" | "reject", note }
// Final approval. Also works while a request is still waiting for the mentor (recorded as skipping them).
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const payload = await getAuth(request);
    if (!payload || !requireAdmin(payload)) {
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
    if (action === "reject" && note.length < 3) {
      return NextResponse.json({ error: "Please give the student a reason." }, { status: 400 });
    }
    if (note.length > GATE_PASS_NOTE_MAX_LENGTH) {
      return NextResponse.json({ error: `Note must be ${GATE_PASS_NOTE_MAX_LENGTH} characters or fewer.` }, { status: 400 });
    }

    await connectDB();

    const pass = await GatePass.findById(id).lean<IGatePass>();
    if (!pass) return NextResponse.json({ error: "Request not found" }, { status: 404 });

    const now = new Date();
    const status = nextStatus("admin", action, pass.status);
    if (!status || displayStatus(pass, now) === "expired") {
      return NextResponse.json({ error: "This request has already been decided or has expired." }, { status: 409 });
    }

    const admin = await User.findById(payload.userId).select("name").lean<Pick<IUser, "name">>();
    const adminName = admin?.name ?? "Admin";
    const skippedMentor = pass.status === "pending_mentor";

    // Matching on the status we just read means a mentor deciding at the same moment can't be overwritten.
    const updated = await GatePass.findOneAndUpdate(
      { _id: id, status: pass.status },
      {
        status,
        adminDecision: {
          approved: action === "approve",
          userId: payload.userId,
          name: adminName,
          at: now,
          note: note || undefined,
          skippedMentor,
        },
      },
      { new: true }
    ).lean<IGatePass>();
    if (!updated) {
      return NextResponse.json({ error: "This request was just updated. Refresh and try again." }, { status: 409 });
    }

    const when = `${formatPassDate(pass.date)}, ${formatLeaveTime(pass.leaveTime)}`;
    await notifyUsers({
      recipientUserIds: [pass.userId.toString()],
      type: "gate_pass_decision",
      actorUserId: payload.userId,
      actorName: adminName,
      title: action === "approve" ? "Your gate pass is approved" : "Your gate pass request was rejected",
      preview: action === "approve" ? `${when}. Open it to show at the gate.` : `${when}. ${note}`,
      link: "/student/gate-pass",
    });

    await logAudit(
      payload,
      "update",
      "GatePass",
      `${action === "approve" ? "Approved" : "Rejected"} gate pass for ${pass.studentName} (${pass.rollNo}) for ${when}${skippedMentor ? " without waiting for the mentor" : ""}${note ? `: ${note}` : ""}`,
      id
    );

    return NextResponse.json({ pass: serializeGatePass(updated, now) });
  } catch (error) {
    reportError("admin/gate-passes decision error", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
