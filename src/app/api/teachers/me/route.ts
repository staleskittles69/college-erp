import { NextRequest, NextResponse } from "next/server";
import connectDB from "@/lib/db";
import User, { IUser } from "@/models/User";
import { getAuth } from "@/lib/api-auth";
import { reportError } from "@/lib/reportError";

export async function GET(request: NextRequest) {
  try {
    const payload = await getAuth(request);
    if (!payload) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (payload.role !== "teacher") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    await connectDB();
    const user = await User.findById(payload.userId).lean() as IUser | null;
    if (!user) return NextResponse.json({ error: "Not found" }, { status: 404 });

    return NextResponse.json({ userId: payload.userId, name: user.name, email: user.email });
  } catch (error) {
    reportError("teachers/me GET error", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
