import { describe, expect, it } from "vitest";
import Attendance from "@/models/Attendance";
import Subject from "@/models/Subject";
import { setupTestDatabase } from "@/test/db";
import { call, cookieFor, createAdmin, createStudent, createTeacher } from "@/test/api";
import { GET, PATCH, POST } from "./route";

setupTestDatabase();

async function setup() {
  const { user: teacherUser, teacher } = await createTeacher({ teaching: [{ branch: "CSE", year: 2, sections: ["Section 1"] }] });
  await Subject.create({ name: "DBMS", code: "CS201", department: "cse", teacherIds: [teacher._id] });
  const own = await createStudent({ branch: "CSE", year: 2, section: "Section 1" });
  const other = await createStudent({ branch: "CSE", year: 2, section: "Section 2" });
  return { teacherCookie: await cookieFor(teacherUser), own, other };
}

const slot = { subject: "DBMS", date: "2026-10-20", period: 2 };

describe("POST /api/attendance", () => {
  it("lets a teacher mark their own class and subject", async () => {
    const { teacherCookie, own } = await setup();
    const result = await call(POST, {
      method: "POST",
      cookie: teacherCookie,
      body: { ...slot, bulk: [{ studentId: own.user._id.toString(), status: "present" }] },
    });
    expect(result.status).toBe(200);
    expect(result.json).toEqual({ success: true, count: 1 });
    expect(await Attendance.countDocuments({ studentId: own.user._id, status: "present", period: 2 })).toBe(1);
  });

  it("refuses a class the teacher doesn't teach", async () => {
    const { teacherCookie, other } = await setup();
    const result = await call(POST, {
      method: "POST",
      cookie: teacherCookie,
      body: { ...slot, studentId: other.user._id.toString(), status: "present" },
    });
    expect(result.status).toBe(403);
    expect(await Attendance.countDocuments()).toBe(0);
  });

  it("validates the body with the original messages", async () => {
    const { teacherCookie, own } = await setup();
    const missing = await call(POST, { method: "POST", cookie: teacherCookie, body: { subject: "DBMS", period: 2, bulk: [] } });
    expect(missing.status).toBe(400);
    expect(missing.json.error).toMatch(/^Attendance needs a subject/);

    const noPeriod = await call(POST, {
      method: "POST",
      cookie: teacherCookie,
      body: { ...slot, period: 9, studentId: own.user._id.toString(), status: "absent" },
    });
    expect(noPeriod.json.error).toBe("Pick the period this class was in");
  });

  it("re-marking the same slot updates instead of duplicating", async () => {
    const { own } = await setup();
    const cookie = await cookieFor(await createAdmin());
    const studentId = own.user._id.toString();
    await call(POST, { method: "POST", cookie, body: { ...slot, studentId, status: "present" } });
    const second = await call(POST, { method: "POST", cookie, body: { ...slot, studentId, status: "absent" } });
    expect(second.json).toMatchObject({ studentId, status: "absent", period: 2 });
    expect(await Attendance.countDocuments()).toBe(1);
  });
});

describe("GET /api/attendance", () => {
  it("students only ever get their own records", async () => {
    const { own, other } = await setup();
    const admin = await cookieFor(await createAdmin());
    for (const student of [own, other]) {
      await call(POST, { method: "POST", cookie: admin, body: { ...slot, studentId: student.user._id.toString(), status: "present" } });
    }
    const result = await call(GET, { cookie: await cookieFor(own.user), url: `/api/attendance?studentId=${other.user._id}` });
    expect(result.status).toBe(200);
    expect(result.json).toHaveLength(1);
    expect(result.json[0].studentId).toBe(own.user._id.toString());
  });

  it("staff must narrow the request", async () => {
    const result = await call(GET, { cookie: await cookieFor(await createAdmin()), url: "/api/attendance" });
    expect(result.status).toBe(400);
  });

  it("filters by class through the students' user records", async () => {
    const { own, other } = await setup();
    const admin = await cookieFor(await createAdmin());
    for (const student of [own, other]) {
      await call(POST, { method: "POST", cookie: admin, body: { ...slot, studentId: student.user._id.toString(), status: "present" } });
    }
    const result = await call(GET, { cookie: admin, url: "/api/attendance?branch=CSE&year=2&section=Section%202" });
    expect(result.json.map((row: { studentId: string }) => row.studentId)).toEqual([other.user._id.toString()]);
  });
});

describe("PATCH /api/attendance", () => {
  it("lets admins correct a record and rejects bad ids with 400", async () => {
    const { own } = await setup();
    const admin = await cookieFor(await createAdmin());
    const created = await call(POST, { method: "POST", cookie: admin, body: { ...slot, studentId: own.user._id.toString(), status: "present" } });
    const fixed = await call(PATCH, { method: "PATCH", cookie: admin, body: { id: created.json._id, status: "absent" } });
    expect(fixed.json).toMatchObject({ _id: created.json._id, status: "absent" });
    const bad = await call(PATCH, { method: "PATCH", cookie: admin, body: { id: "nope", status: "absent" } });
    expect(bad.status).toBe(400);
  });
});
