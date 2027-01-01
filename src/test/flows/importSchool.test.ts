import { expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_INSTITUTION_TYPE = "school";
});

import { randomUUID } from "crypto";
import { setupTestDatabase } from "@/test/db";
import { call, cookieFor, createAdmin } from "@/test/api";
import User from "@/models/User";
import { importColumns } from "@/shared/importRows";
import { POST as checkRoute } from "@/app/api/admin/import/check/route";
import { POST as importRoute } from "@/app/api/admin/import/route";

setupTestDatabase();

const row = (values: Record<string, string>) => ({ key: randomUUID(), line: 2, name: "Asha Rao", section: "a", ...values });

it("places children by class, and asks for a stream in classes 11 and 12", async () => {
  const cookie = await cookieFor(await createAdmin());
  expect(importColumns("students", false).map((column) => column.heading)).toEqual(["Name", "Class", "Section", "Stream"]);

  const rows = [row({ className: "LKG" }), row({ className: "Class 5" }), row({ className: "11" }), row({ className: "XI", stream: "science" }), row({ className: "14" })];
  const checked = (await call(checkRoute, { method: "POST", cookie, body: { kind: "students", rows } })).json;
  expect(checked.map((item: { place: string }) => item.place)).toEqual(["LKG, A", "Class 5, A", "A", "Class 11, A", "A"]);
  expect(checked.map((item: { problems: string[] }) => item.problems.length)).toEqual([0, 0, 1, 0, 1]);

  const saved = (await call(importRoute, { method: "POST", cookie, body: { kind: "students", rows: [rows[1], rows[3]] } })).json;
  expect(saved.map((item: { ok: boolean }) => item.ok)).toEqual([true, true]);
  const students = await User.find({ role: "student" }).sort({ year: 1 }).lean();
  expect(students.map((student) => [student.branch, student.year, student.section])).toEqual([["PRIMARY", 8, "A"], ["SCIENCE", 14, "A"]]);
});
