import { NextRequest, NextResponse } from "next/server";
import connectDB from "@/lib/db";
import Query from "@/models/Query";
import { getAuth, requireAdmin } from "@/lib/api-auth";
import { logAudit } from "@/server/audit/log";
import mongoose from "mongoose";
import { reportError } from "@/lib/reportError";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const payload = await getAuth(request);
    if (!payload) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }

    const body = await request.json();
    const { status, reply } = body;
    if (status !== "open" && status !== "resolved" && status !== "closed") {
      return NextResponse.json({ error: "status must be 'open', 'resolved' or 'closed'" }, { status: 400 });
    }
    if (status === "resolved" && !reply?.trim()) {
      return NextResponse.json({ error: "A reply is required to mark a query resolved." }, { status: 400 });
    }

    await connectDB();

    const existing = await Query.findById(id).select("toRole toUserId").lean<{
      toRole: "admin" | "teacher";
      toUserId?: mongoose.Types.ObjectId;
    }>();
    if (!existing) return NextResponse.json({ error: "Query not found" }, { status: 404 });

    const isRecipientTeacher =
      payload.role === "teacher" &&
      existing.toRole === "teacher" &&
      existing.toUserId?.toString() === payload.userId;

    if (!requireAdmin(payload) && !isRecipientTeacher) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const update: { status: string; reply?: string } = { status };
    if (status === "resolved") update.reply = reply.trim();

    const query = await Query.findByIdAndUpdate(id, update, { new: true });
    if (!query) return NextResponse.json({ error: "Query not found" }, { status: 404 });

    await logAudit(
      payload,
      "update",
      "Query",
      `Marked query "${query.subject}" from ${query.fromName} as ${status}`,
      query._id.toString()
    );

    return NextResponse.json({
      _id: query._id.toString(),
      fromName: query.fromName,
      fromRole: query.fromRole,
      toRole: query.toRole,
      toName: query.toName,
      subject: query.subject,
      message: query.message,
      status: query.status,
      reply: query.reply,
      createdAt: query.createdAt,
    });
  } catch (error) {
    reportError("Query PATCH error", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
