import { NextRequest, NextResponse } from "next/server";
import connectDB from "@/lib/db";
import GatePass, { IGatePass } from "@/models/GatePass";
import SectionMentor, { ISectionMentor } from "@/models/SectionMentor";
import { getAuth } from "@/lib/api-auth";
import { collegeDateISO } from "@/lib/utils";
import { approvedThisMonth, parentContacts, serializeGatePass } from "@/server/gatePasses/records";
import { reportError } from "@/lib/reportError";

// GET /api/teachers/gate-passes?view=pending|history — requests from the sections this teacher mentors.
// Pending requests come with the parents' phone numbers, so the mentor can call before deciding.
export async function GET(request: NextRequest) {
  try {
    const payload = await getAuth(request);
    if (!payload || payload.role !== "teacher") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await connectDB();

    const sections = await SectionMentor.find({ teacherUserId: payload.userId })
      .select("branch year section")
      .sort({ branch: 1, year: 1, section: 1 })
      .lean<ISectionMentor[]>();
    const sectionList = sections.map(({ branch, year, section }) => ({ branch, year, section }));
    if (sectionList.length === 0) {
      return NextResponse.json({ sections: [], passes: [], pendingCount: 0 });
    }

    const today = collegeDateISO();
    const inMySections = { $or: sectionList };
    const pendingFilter = { ...inMySections, status: "pending_mentor", date: { $gte: today } };
    const view = new URL(request.url).searchParams.get("view") === "history" ? "history" : "pending";

    const [passes, pendingCount] = await Promise.all([
      view === "pending"
        ? GatePass.find(pendingFilter).sort({ date: 1, leaveTime: 1 }).limit(200).lean<IGatePass[]>()
        : GatePass.find({ ...inMySections, status: { $ne: "pending_mentor" } })
            .sort({ date: -1, createdAt: -1 })
            .limit(100)
            .lean<IGatePass[]>(),
      GatePass.countDocuments(pendingFilter),
    ]);

    const userIds = [...new Set(passes.map((pass) => pass.userId.toString()))];
    const [contacts, monthCounts] =
      view === "pending"
        ? await Promise.all([parentContacts(userIds), approvedThisMonth(userIds, today)])
        : [new Map(), new Map()];

    const now = new Date();
    return NextResponse.json({
      sections: sectionList,
      pendingCount,
      passes: passes.map((pass) => ({
        ...serializeGatePass(pass, now),
        contacts: contacts.get(pass.userId.toString()) ?? [],
        approvedThisMonth: monthCounts.get(pass.userId.toString()) ?? 0,
      })),
    });
  } catch (error) {
    reportError("teachers/gate-passes GET error", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
