import { beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "crypto";
import { setupTestDatabase } from "@/test/db";
import { call, cookieFor, createAdmin, createParent, createStudent, createTeacher } from "@/test/api";
import User from "@/models/User";
import Student from "@/models/Student";
import Teacher from "@/models/Teacher";
import { comparePassword } from "@/lib/auth";
import type { CheckedRow, ImportResult } from "@/shared/importRows";
import { POST as checkRoute } from "@/app/api/admin/import/check/route";
import { POST as importRoute } from "@/app/api/admin/import/route";

setupTestDatabase();

let admin: string;
beforeEach(async () => {
  admin = await cookieFor(await createAdmin());
});

let line = 1;
const student = (values: Record<string, unknown> = {}) => ({ key: randomUUID(), line: ++line, name: "Asha Rao", branch: "cse", semester: "3", section: "1", ...values });
const teacher = (values: Record<string, unknown> = {}) => ({ key: randomUUID(), line: ++line, name: "Meena Iyer", email: "meena@example.com", department: "CSE", ...values });

async function check(kind: string, rows: unknown[]): Promise<CheckedRow[]> {
  const response = await call(checkRoute, { method: "POST", cookie: admin, body: { kind, rows } });
  expect(response.status).toBe(200);
  return response.json;
}
async function save(kind: string, rows: unknown[]): Promise<ImportResult[]> {
  const response = await call(importRoute, { method: "POST", cookie: admin, body: { kind, rows } });
  expect(response.status).toBe(200);
  return response.json;
}
const passwordWorks = async (email: string, password: string) => comparePassword(password, (await User.findOne({ email }).select("+password"))!.password);

describe("checking a file", () => {
  it("lists each row's problems and saves nothing", async () => {
    const before = await User.countDocuments();
    const checked = await check("students", [
      student(),
      student({ name: undefined, branch: "ABC", semester: "9", section: undefined }),
      student({ name: "Ravi", parentEmail: "not-an-email", parentName: "P" }),
      student({ name: "Kiran", parentEmail: "p@example.com" }),
      student({ name: "Devi", parentName: "No Email" }),
    ]);
    expect(checked.map((row) => row.problems.length)).toEqual([0, 4, 1, 1, 0]);
    expect(checked[1].problems).toContain('There is no branch called "ABC"');
    expect(checked[4].notes).toHaveLength(1);
    expect(await User.countDocuments()).toBe(before);
  });

  it("flags names already in the class, and parent emails already in use", async () => {
    const { user: existing } = await createStudent({ name: "Asha Rao" });
    const parent = await createParent([existing._id], "Sunita Rao");
    const { user: staff } = await createTeacher();
    const checked = await check("students", [
      student({ name: "asha  rao" }),
      student({ name: "Ravi", parentName: "Sunita Rao", parentEmail: parent.email }),
      student({ name: "Kiran", parentName: "X", parentEmail: staff.email }),
      student({ name: "Devi", parentName: "New", parentEmail: "new@example.com" }),
      student({ name: "Dev", parentName: "New", parentEmail: "new@example.com" }),
      student({ name: "Zoya", parentName: "Someone Else", parentEmail: "new@example.com" }),
      student({ name: "Zoya" }),
    ]);
    expect(checked.map((row) => row.duplicate)).toEqual([true, false, false, false, false, false, true]);
    expect(checked.map((row) => row.parentLink?.confirm)).toEqual([undefined, true, undefined, undefined, false, true, undefined]);
    expect(checked[2].problems).toHaveLength(1);
  });

  it("finds teacher emails that are taken or repeated", async () => {
    const { user: staff } = await createTeacher();
    const checked = await check("teachers", [teacher({ email: staff.email }), teacher(), teacher(), teacher({ email: "b@example.com", department: "Magic" })]);
    expect(checked.map((row) => row.problems.length)).toEqual([1, 0, 1, 1]);
  });
});

describe("saving", () => {
  it("adds students with a parent shared by two children", async () => {
    const parent = { parentName: "Sunita Rao", parentEmail: "sunita@example.com", parentPhone: "9876543210" };
    const [first, second] = await save("students", [student(parent), student({ name: "Arjun Rao", ...parent, linkParent: true })]);
    expect([first.ok, second.ok, first.note, second.note]).toEqual([true, true, undefined, undefined]);
    expect(first.rollNo).not.toBe(second.rollNo);
    expect(await passwordWorks(first.login!, first.password!)).toBe(true);
    expect(await passwordWorks("sunita@example.com", first.parentPassword!)).toBe(true);
    expect(second.parentPassword).toBeUndefined();
    expect(await User.countDocuments({ role: "parent" })).toBe(1);
    expect(await User.countDocuments({ role: { $in: ["student", "parent"] }, mustChangePassword: true })).toBe(3);
  });

  it("doesn't add anyone twice when the same rows are sent again, and gives passwords that work", async () => {
    const rows = [student({ parentName: "Sunita Rao", parentEmail: "sunita@example.com" }), student({ name: "Ravi" })];
    const first = await save("students", rows);
    const again = await save("students", rows);
    expect(again.map((result) => result.rollNo)).toEqual(first.map((result) => result.rollNo));
    expect(await Student.countDocuments()).toBe(2);
    expect(await User.countDocuments({ role: "parent" })).toBe(1);
    expect(await passwordWorks(again[0].login!, again[0].password!)).toBe(true);
    expect(await passwordWorks("sunita@example.com", again[0].parentPassword!)).toBe(true);

    await User.updateOne({ email: again[1].login }, { mustChangePassword: false });
    expect((await save("students", rows))[1]).toMatchObject({ ok: true, login: again[1].login });
    expect(await passwordWorks(again[1].login!, again[1].password!)).toBe(true);
  });

  it("finishes a row that was cut off halfway, but not while it may still be running", async () => {
    const row = student();
    const [made] = await save("students", [row]);
    await Student.deleteMany({});
    expect((await save("students", [row]))[0]).toMatchObject({ ok: false });
    await User.collection.updateOne({ email: made.login }, { $set: { createdAt: new Date(Date.now() - 120_000) } });
    expect((await save("students", [row]))[0].ok).toBe(true);
    expect([await Student.countDocuments(), await User.countDocuments({ role: "student" })]).toEqual([1, 1]);
  });

  it("keeps the good rows when another fails, and doesn't link an existing parent without the tick", async () => {
    const { user: existing } = await createStudent();
    const parent = await createParent([existing._id], "Sunita Rao");
    const results = await save("students", [student({ section: "" }), student({ parentName: "Sunita Rao", parentEmail: parent.email })]);
    expect(results.map((result) => result.ok)).toEqual([false, true]);
    expect(results[1].note).toMatch(/not the parent/);
    expect(results[1].password).toBeTruthy();
  });

  it("adds teachers once", async () => {
    const rows = [teacher(), teacher({ email: "b@example.com" })];
    await save("teachers", rows);
    const again = await save("teachers", rows);
    expect(again.every((result) => result.ok)).toBe(true);
    expect(await Teacher.countDocuments()).toBe(2);
    expect(await passwordWorks("meena@example.com", again[0].password!)).toBe(true);
  });

  it("is for admins only, in small batches", async () => {
    const cookie = await cookieFor((await createTeacher()).user);
    for (const handler of [checkRoute, importRoute]) {
      expect((await call(handler, { method: "POST", cookie, body: { kind: "students", rows: [student()] } })).status).toBe(403);
    }
    const tooMany = Array.from({ length: 6 }, () => student());
    expect((await call(importRoute, { method: "POST", cookie: admin, body: { kind: "students", rows: tooMany } })).status).toBe(400);
  });
});
