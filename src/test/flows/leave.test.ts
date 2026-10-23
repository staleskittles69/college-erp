import { describe, expect, it } from "vitest";
import Subject from "@/models/Subject";
import Timetable from "@/models/Timetable";
import Substitution from "@/models/Substitution";
import { addDays } from "@/lib/gatePass";
import { weekdayIndex } from "@/lib/leave";
import { collegeDateISO } from "@/lib/utils";
import { setupTestDatabase } from "@/test/db";
import { call, cookieFor, createAdmin, createTeacher } from "@/test/api";
import { GET as myLeave, POST as requestLeave } from "@/app/api/teachers/leave/route";
import { GET as detail, PATCH as decide } from "@/app/api/admin/leave/[id]/route";

setupTestDatabase();

// A weekday a week from now, so it's in the future and has a timetable row.
const leaveDay = () => {
  let day = addDays(collegeDateISO(), 7);
  while (weekdayIndex(day) === 0) day = addDays(day, 1);
  return day;
};

async function setup() {
  const { user, teacher } = await createTeacher({ name: "Asha", teaching: [{ branch: "CSE", year: 2, sections: ["Section 1"] }] });
  const { user: colleagueUser, teacher: colleague } = await createTeacher({ name: "Bala", teaching: [] });
  await Subject.create({ name: "DBMS", department: "cse", teacherIds: [teacher._id] });
  const day = leaveDay();
  await Timetable.create({ branch: "CSE", semester: 2, section: "Section 1", dayOfWeek: weekdayIndex(day), slots: [{ subject: "DBMS", period: 2, time: "9:50 AM", room: "101" }] });
  return { day, teacherCookie: await cookieFor(user), colleague, colleagueUser, adminCookie: await cookieFor(await createAdmin()) };
}

describe("teacher leave", () => {
  it("approving assigns a substitute; rejecting afterwards drops the cover", async () => {
    const { day, teacherCookie, colleague, adminCookie } = await setup();
    const created = await call(requestLeave, { method: "POST", cookie: teacherCookie, body: { fromDate: day, toDate: day, reason: "Conference" } });
    expect(created.status).toBe(200);
    const id = created.json._id;

    const info = await call(detail, { cookie: adminCookie, params: { id } });
    expect(info.json.classes).toHaveLength(1);
    expect(info.json.classes[0].candidates.map((candidate: { name: string }) => candidate.name)).toEqual(["Bala"]);

    const approved = await call(decide, {
      method: "PATCH",
      cookie: adminCookie,
      params: { id },
      body: { action: "approve", assignments: [{ date: day, period: 2, substituteTeacherId: colleague._id.toString() }] },
    });
    expect(approved.json).toMatchObject({ status: "approved", covered: 1, uncovered: 0 });
    expect(await Substitution.countDocuments({ substituteTeacherId: colleague._id })).toBe(1);

    const mine = await call(myLeave, { cookie: teacherCookie });
    expect(mine.json.requests[0].substitutions[0].substituteName).toBe("Bala");

    const rejected = await call(decide, { method: "PATCH", cookie: adminCookie, params: { id }, body: { action: "reject", adminNote: "Exam week" } });
    expect(rejected.json.status).toBe("rejected");
    expect(await Substitution.countDocuments()).toBe(0);
  });

  it("refuses a substitute choice that isn't one of the leave's classes", async () => {
    const { day, teacherCookie, colleague, adminCookie } = await setup();
    const created = await call(requestLeave, { method: "POST", cookie: teacherCookie, body: { fromDate: day, toDate: day, reason: "Conference" } });
    const result = await call(decide, {
      method: "PATCH",
      cookie: adminCookie,
      params: { id: created.json._id },
      body: { action: "approve", assignments: [{ date: day, period: 5, substituteTeacherId: colleague._id.toString() }] },
    });
    expect(result.status).toBe(400);
    expect(result.json.error).toBe("One of the substitute choices doesn't match a class in this leave.");
  });

  it("rejects overlapping requests and past dates", async () => {
    const { day, teacherCookie } = await setup();
    await call(requestLeave, { method: "POST", cookie: teacherCookie, body: { fromDate: day, toDate: day, reason: "Conference" } });
    const overlap = await call(requestLeave, { method: "POST", cookie: teacherCookie, body: { fromDate: day, toDate: day, reason: "Again" } });
    expect(overlap.status).toBe(409);
    const past = await call(requestLeave, { method: "POST", cookie: teacherCookie, body: { fromDate: "2020-01-01", toDate: "2020-01-01", reason: "Old" } });
    expect(past.json.error).toBe("Leave can't start in the past.");
  });
});
