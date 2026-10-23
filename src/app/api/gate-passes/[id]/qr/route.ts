import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import QRCode from "qrcode";
import connectDB from "@/lib/db";
import GatePass, { IGatePass } from "@/models/GatePass";
import { getAuth } from "@/lib/api-auth";
import { passState } from "@/lib/gatePass";
import { currentSlice, gatePassQrText, sliceEndsAt } from "@/server/gatePasses/code";
import { serializeGatePass } from "@/server/gatePasses/records";
import { reportError } from "@/lib/reportError";

const NO_STORE = { "Cache-Control": "no-store" };

// GET /api/gate-passes/[id]/qr — the live QR for the student's own approved pass, while it's valid.
// The page calls this again every ~25 seconds; each answer is also the server confirming the pass is real.
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const payload = await getAuth(request);
    if (!payload || payload.role !== "student") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403, headers: NO_STORE });
    }

    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400, headers: NO_STORE });
    }

    await connectDB();

    const pass = await GatePass.findOne({ _id: id, userId: payload.userId }).select("+qrSecret").lean<IGatePass>();
    if (!pass) return NextResponse.json({ error: "Pass not found" }, { status: 404, headers: NO_STORE });

    const now = new Date();
    const serialized = serializeGatePass(pass, now);
    if (pass.status !== "approved") {
      return NextResponse.json({ error: "This pass isn't approved.", pass: serialized }, { status: 409, headers: NO_STORE });
    }

    const state = passState(pass, now);
    if (state !== "active") {
      return NextResponse.json({ state, pass: serialized }, { headers: NO_STORE });
    }

    const slice = currentSlice(now);
    const qr = await QRCode.toDataURL(gatePassQrText(pass.qrSecret, pass._id.toString(), slice), {
      errorCorrectionLevel: "M",
      margin: 1,
      width: 320,
    });

    return NextResponse.json(
      {
        state,
        qr,
        serverTime: now.toISOString(),
        refreshAt: sliceEndsAt(slice).toISOString(),
        pass: serialized,
      },
      { headers: NO_STORE }
    );
  } catch (error) {
    reportError("gate-passes qr error", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
