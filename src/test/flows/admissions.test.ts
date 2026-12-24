import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_INSTITUTION_TYPE = "school";
});

import Applicant from "@/models/Applicant";
import Student from "@/models/Student";
import User from "@/models/User";
import { academicStartYear } from "@/lib/utils/rollNumber";
import { GET as list, POST as create } from "@/app/api/admin/admissions/route";
import { DELETE as remove, PATCH as update } from "@/app/api/admin/admissions/[id]/route";
import { POST as admit } from "@/app/api/admin/admissions/[id]/admit/route";
import { GET as students } from "@/app/api/students/route";
import { call, cookieFor, createAdmin, createTeacher } from "@/test/api";
import { setupTestDatabase } from "@/test/db";

setupTestDatabase();

const now = academicStartYear();
const DETAILS = {
  name: "Asha Menon", dob: "2020-06-01", gender: "Female", branch: "PRIMARY", year: 4, academicYear: now, previousSchool: "Little Steps",
  relation: "Mother", parentName: "Leela Menon", parentPhone: "+91 98765 43210", parentEmail: "", address: "12 Lake Road",
};
let admin: string;
beforeEach(async () => {
  admin = await cookieFor(await createAdmin());
});

const add = (extra = {}) => call(create, { method: "POST", cookie: admin, body: { ...DETAILS, ...extra } });
const patch = (id: string, body: object) => call(update, { method: "PATCH", cookie: admin, params: { id }, body });
const take = (id: string) => call(admit, { method: "POST", cookie: admin, params: { id }, body: { section: "Section 1" } });
const offered = async (extra = {}) => {
  const { json } = await add(extra);
  await patch(json.id, { status: "offered" });
  return json.id as string;
};
const classList = async () => (await call(students, { url: "http://localhost/api/students?branch=PRIMARY&year=4&section=Section%201", cookie: admin })).json.length;

describe("admissions", () => {
  it("is for admins only and checks the details", async () => {
    const { user } = await createTeacher();
    expect((await call(list, { cookie: await cookieFor(user) })).status).toBe(403);
    for (const extra of [{ name: "" }, { parentPhone: "abc" }, { year: 14 }, { academicYear: now + 2 }, { parentEmail: "nope" }]) {
      expect([extra, (await add(extra)).status]).toEqual([extra, 400]);
    }
    expect((await add()).status).toBe(200);
    expect((await add({ name: "asha menon" })).status).toBe(409);
  });

  it("keeps documents and notes, and only admits after an offer", async () => {
    const { json } = await add();
    await patch(json.id, { documents: ["Birth certificate"] });
    const { json: saved } = await patch(json.id, { note: "Visited on Monday" });
    expect(saved).toMatchObject({ documents: ["Birth certificate"], notes: [{ text: "Visited on Monday" }] });
    expect((await patch(json.id, { status: "admitted" })).status).toBe(400);
    expect((await take(json.id)).status).toBe(409);
    expect(await Student.countDocuments()).toBe(0);
  });

  it("creates one student, even when admitted twice at once, and copies the details", async () => {
    const id = await offered();
    const results = await Promise.all([take(id), take(id)]);
    expect(results.map((result) => result.status).sort()).toEqual([200, 409]);
    const student = await Student.findOne().lean();
    expect(await Student.countDocuments()).toBe(1);
    expect(student).toMatchObject({ name: "Asha Menon", branch: "PRIMARY", section: "Section 1", personalDetails: { dob: "2020-06-01" }, parentDetails: { motherName: "Leela Menon", motherMobileNo: "+91 98765 43210" } });
    expect(await classList()).toBe(1);
    expect((await patch(id, { note: "late" })).status).toBe(409);
    expect((await call(remove, { method: "DELETE", cookie: admin, params: { id } })).status).toBe(409);
  });

  it("keeps a child admitted for next year out of this year's class list", async () => {
    const { json } = await take(await offered({ academicYear: now + 1 }));
    expect(json.rollNo.slice(0, 2)).toBe(String((now + 1) % 100).padStart(2, "0"));
    expect(await classList()).toBe(0);
    expect(await User.findById(json.userId).lean()).toMatchObject({ placedFor: now + 1, startsFrom: now + 1 });
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(Date.UTC(now + 1, 4, 1)) });
    try {
      const { listStudents } = await import("@/server/students/repository");
      expect(await listStudents({ branch: "PRIMARY", year: 4, section: "Section 1" })).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("puts the offer back if the student can't be created", async () => {
    const id = await offered();
    const spy = vi.spyOn(Student, "create").mockRejectedValueOnce(new Error("database down"));
    expect((await take(id)).status).toBe(500);
    spy.mockRestore();
    expect((await Applicant.findById(id))?.status).toBe("offered");
    expect(await User.countDocuments({ role: "student" })).toBe(0);
    expect((await take(id)).status).toBe(200);
  });
});
