import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import connectDB from "@/lib/db";
import GatePass, { IGatePass } from "@/models/GatePass";
import { getAuth, requireAdmin } from "@/lib/api-auth";
import { logAudit } from "@/server/audit/log";
import { formatLeaveTime, formatPassDate } from "@/lib/gatePass";
import { reportError } from "@/lib/reportError";

// DELETE /api/admin/gate-passes/[id] — remove a pass or request that was entered by mistake
export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const payload = await getAuth(request);
    if (!payload || !requireAdmin(payload)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }

    await connectDB();

    const pass = await GatePass.findByIdAndDelete(id).lean<IGatePass>();
    if (!pass) {
      return NextResponse.json({ error: "Entry not found" }, { status: 404 });
    }

    await logAudit(
      payload,
      "delete",
      "GatePass",
      `Removed gate pass for ${pass.studentName} (${pass.rollNo}) on ${formatPassDate(pass.date)}, ${formatLeaveTime(pass.leaveTime)}`,
      id
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    reportError("admin/gate-passes DELETE error", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
