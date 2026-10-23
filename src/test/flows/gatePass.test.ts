import { describe, expect, it } from "vitest";
import GatePass from "@/models/GatePass";
import SectionMentor from "@/models/SectionMentor";
import Notification from "@/models/Notification";
import { addDays } from "@/lib/gatePass";
import { collegeDateISO } from "@/lib/utils";
import { setupTestDatabase } from "@/test/db";
import { call, cookieFor, createAdmin, createStudent, createTeacher } from "@/test/api";
import { GET as myPasses, POST as requestPass } from "@/app/api/gate-passes/route";
import { POST as cancel } from "@/app/api/gate-passes/[id]/cancel/route";
import { GET as qr } from "@/app/api/gate-passes/[id]/qr/route";
import { GET as mentorQueue } from "@/app/api/teachers/gate-passes/route";
import { POST as mentorDecision } from "@/app/api/teachers/gate-passes/[id]/decision/route";
import { GET as adminQueue, POST as emergency } from "@/app/api/admin/gate-passes/route";
import { POST as adminDecision } from "@/app/api/admin/gate-passes/[id]/decision/route";

setupTestDatabase();

const tomorrow = () => addDays(collegeDateISO(), 1);

async function setup() {
  const student = await createStudent({ branch: "CSE", year: 2, section: "Section 1" });
  const { user: mentorUser } = await createTeacher();
  await SectionMentor.create({ branch: "CSE", year: 2, section: "Section 1", teacherUserId: mentorUser._id, teacherName: mentorUser.name });
  const admin = await createAdmin();
  return {
    student,
    studentCookie: await cookieFor(student.user),
    mentorCookie: await cookieFor(mentorUser),
    adminCookie: await cookieFor(admin),
  };
}

describe("gate pass flow", () => {
  it("student → mentor (parent confirmed) → admin → approved", async () => {
    const { student, studentCookie, mentorCookie, adminCookie } = await setup();

    const created = await call(requestPass, {
      method: "POST",
      cookie: studentCookie,
      body: { date: tomorrow(), leaveTime: "14:00", reason: "Doctor's appointment" },
    });
    expect(created.status).toBe(201);
    const id = created.json.pass._id;
    expect(created.json.pass.status).toBe("pending_mentor");

    const queue = await call(mentorQueue, { cookie: mentorCookie });
    expect(queue.json.pendingCount).toBe(1);

    const noParent = await call(mentorDecision, { method: "POST", cookie: mentorCookie, params: { id }, body: { action: "approve" } });
    expect(noParent.status).toBe(400);
    const approved = await call(mentorDecision, { method: "POST", cookie: mentorCookie, params: { id }, body: { action: "approve", parentConfirmed: true } });
    expect(approved.json.pass.status).toBe("pending_admin");
    expect(await Notification.countDocuments({ type: "gate_pass_request", link: "/admin/gate-passes" })).toBe(1);

    const waiting = await call(adminQueue, { cookie: adminCookie, url: "/api/admin/gate-passes?view=waiting" });
    expect(waiting.json.waitingCount).toBe(1);

    const final = await call(adminDecision, { method: "POST", cookie: adminCookie, params: { id }, body: { action: "approve" } });
    expect(final.json.pass.status).toBe("approved");

    // Tomorrow's pass isn't usable yet, so no QR is issued.
    const code = await call(qr, { cookie: studentCookie, params: { id } });
    expect(code.json.state).toBe("not_yet");
    expect(code.json.qr).toBeUndefined();
    expect(code.response.headers.get("cache-control")).toBe("no-store");

    expect((await call(myPasses, { cookie: studentCookie })).json.passes).toHaveLength(1);
    expect(student.user._id.toString()).toBe(final.json.pass.userId);
  });

  it("only the section's mentor can decide, and rejecting needs a reason", async () => {
    const { studentCookie, mentorCookie } = await setup();
    const { user: otherTeacher } = await createTeacher();
    const created = await call(requestPass, { method: "POST", cookie: studentCookie, body: { date: tomorrow(), leaveTime: "14:00", reason: "Family function" } });
    const id = created.json.pass._id;

    const stranger = await call(mentorDecision, { method: "POST", cookie: await cookieFor(otherTeacher), params: { id }, body: { action: "reject", note: "Not your student" } });
    expect(stranger.status).toBe(403);

    const noReason = await call(mentorDecision, { method: "POST", cookie: mentorCookie, params: { id }, body: { action: "reject" } });
    expect(noReason.json.error).toBe("Please give the student a reason.");
  });

  it("refuses a second request for the same day, and lets the student cancel", async () => {
    const { studentCookie } = await setup();
    const body = { date: tomorrow(), leaveTime: "14:00", reason: "Bank work at home" };
    const first = await call(requestPass, { method: "POST", cookie: studentCookie, body });
    const second = await call(requestPass, { method: "POST", cookie: studentCookie, body });
    expect(second.status).toBe(409);

    const cancelled = await call(cancel, { method: "POST", cookie: studentCookie, params: { id: first.json.pass._id } });
    expect(cancelled.json.pass.status).toBe("cancelled");
  });

  it("emergency passes are approved at once and guarded against double clicks", async () => {
    const { student, adminCookie } = await setup();
    const body = { studentId: student.user._id.toString(), reason: "Unwell" };
    const issued = await call(emergency, { method: "POST", cookie: adminCookie, body });
    expect(issued.status).toBe(201);
    expect(issued.json.pass).toMatchObject({ status: "approved", source: "admin_direct" });
    expect((await call(emergency, { method: "POST", cookie: adminCookie, body })).status).toBe(409);
    expect(await GatePass.countDocuments()).toBe(1);
  });
});
