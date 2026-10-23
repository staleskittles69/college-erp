import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import connectDB from "@/lib/db";
import GatePass, { IGatePass } from "@/models/GatePass";
import { getAuth } from "@/lib/api-auth";
import { displayStatus, nextStatus } from "@/lib/gatePass";
import { serializeGatePass } from "@/server/gatePasses/records";
import { reportError } from "@/lib/reportError";

// POST /api/gate-passes/[id]/cancel — the student withdraws their own request or pass (until its day is over).
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const payload = await getAuth(request);
    if (!payload || payload.role !== "student") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }

    await connectDB();

    const pass = await GatePass.findOne({ _id: id, userId: payload.userId }).lean<IGatePass>();
    if (!pass) return NextResponse.json({ error: "Request not found" }, { status: 404 });

    const now = new Date();
    if (displayStatus(pass, now) === "expired" || !nextStatus("student", "cancel", pass.status)) {
      return NextResponse.json({ error: "This request can no longer be cancelled." }, { status: 409 });
    }

    // Only goes through if nobody changed it since we read it.
    const updated = await GatePass.findOneAndUpdate(
      { _id: id, userId: payload.userId, status: pass.status },
      { status: "cancelled", cancelledAt: now },
      { new: true }
    ).lean<IGatePass>();
    if (!updated) {
      return NextResponse.json({ error: "This request was just updated. Refresh and try again." }, { status: 409 });
    }

    return NextResponse.json({ pass: serializeGatePass(updated, now) });
  } catch (error) {
    reportError("gate-passes cancel error", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
