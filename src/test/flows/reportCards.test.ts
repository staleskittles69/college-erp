import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_INSTITUTION_TYPE = "school";
});

import AuditLog from "@/models/AuditLog";
import Marks from "@/models/Marks";
import Notification from "@/models/Notification";
import ReportCard from "@/models/ReportCard";
import SectionMentor from "@/models/SectionMentor";
import Subject from "@/models/Subject";
import { schoolGrade } from "@/lib/grades";
import { currentTerm, termDates } from "@/lib/terms";
import { GET as getCards, PUT as putRemarks } from "@/app/api/report-cards/route";
import { POST as publish } from "@/app/api/report-cards/publish/route";
import { POST as unpublish } from "@/app/api/report-cards/unpublish/route";
import { GET as getMarks, PUT as putMarks } from "@/app/api/teachers/marks/route";
import { GET as myCards } from "@/app/api/students/me/report-cards/route";
import { GET as childCards } from "@/app/api/parents/me/report-cards/route";
import { GET as myMarks } from "@/app/api/students/me/marks/route";
import { call, cookieFor, createAdmin, createParent, createStudent, createTeacher } from "@/test/api";
import { setupTestDatabase } from "@/test/db";

setupTestDatabase();

const { academicYear, term } = currentTerm();
const CLASS = { branch: "PRIMARY", year: 8, section: "Section 1" };
const SCOPE = { ...CLASS, academicYear, term };
const EXAM = { ...CLASS, term, subject: "Maths", examType: "Unit Test" };
const query = (values: Record<string, unknown>) => `http://localhost/api?${new URLSearchParams(Object.entries(values).map(([k, v]) => [k, String(v)]))}`;

type User = Awaited<ReturnType<typeof createStudent>>["user"];
let admin: string, teacher: string, stranger: string;
let asha: User, ravi: User;
const id = (user: { _id: unknown }) => String(user._id);

beforeEach(async () => {
  admin = await cookieFor(await createAdmin());
  const teaching = [{ branch: "PRIMARY", year: 8, sections: ["Section 1"] }];
  const { user: maths, teacher: record } = await createTeacher({ department: "primary", teaching, name: "Maths Teacher" });
  const { user: other } = await createTeacher({ department: "primary", teaching: [], name: "Other Teacher" });
  teacher = await cookieFor(maths);
  stranger = await cookieFor(other);
  await Subject.create({ name: "Maths", department: "primary", teacherIds: [record._id] });
  await Subject.create({ name: "English", department: "primary", teacherIds: [] });
  await SectionMentor.create({ ...CLASS, teacherUserId: maths._id, teacherName: "Maths Teacher" });
  asha = (await createStudent({ ...CLASS, name: "Asha" })).user;
  ravi = (await createStudent({ ...CLASS, name: "Ravi" })).user;
});

const save = (cookie: string, entries: { studentId: string; obtained: number | null }[], extra = {}) =>
  call(putMarks, { method: "PUT", cookie, body: { ...EXAM, max: 50, entries, ...extra } });
const publishAll = () => call(publish, { method: "POST", cookie: admin, body: SCOPE });

describe("school grades", () => {
  it("changes grade exactly at each boundary", () => {
    const expected: [number, string][] = [[100, "A1"], [91, "A1"], [90.9, "A2"], [81, "A2"], [80, "B1"], [71, "B1"], [70, "B2"], [61, "B2"], [60, "C1"], [51, "C1"], [50, "C2"], [41, "C2"], [40, "D"], [33, "D"], [32.9, "E"], [0, "E"]];
    for (const [pct, grade] of expected) expect([pct, schoolGrade(pct, 100)]).toEqual([pct, grade]);
  });

  it("splits the school year into two terms with no gap", () => {
    expect(termDates(2026, 1).before).toEqual(termDates(2026, 2).from);
    expect(currentTerm(new Date("2026-09-30T06:00:00Z"))).toEqual({ academicYear: 2026, term: 1 });
    expect(currentTerm(new Date("2026-10-01T06:00:00Z"))).toEqual({ academicYear: 2026, term: 2 });
    expect(currentTerm(new Date("2027-03-31T06:00:00Z"))).toEqual({ academicYear: 2026, term: 2 });
  });
});

describe("teachers entering marks", () => {
  it("saves, changes and clears a class's marks without making duplicates", async () => {
    expect((await save(teacher, [{ studentId: id(asha), obtained: 40 }, { studentId: id(ravi), obtained: 0 }])).status).toBe(200);
    expect((await save(teacher, [{ studentId: id(asha), obtained: 45 }, { studentId: id(ravi), obtained: null }])).status).toBe(200);
    expect(await Marks.countDocuments()).toBe(1);
    const list = await call(getMarks, { url: query(EXAM), cookie: teacher });
    expect(list.json.max).toBe(50);
    expect(list.json.students.map((s: { name: string; obtained: number | null }) => [s.name, s.obtained])).toEqual([["Asha", 45], ["Ravi", null]]);
  });

  it("refuses other classes, other subjects, other roles and marks above the maximum", async () => {
    const one = [{ studentId: id(asha), obtained: 40 }];
    expect((await save(stranger, one)).status).toBe(403);
    expect((await save(teacher, one, { subject: "English" })).status).toBe(403);
    expect((await save(teacher, one, { section: "Section 2" })).status).toBe(403);
    expect((await save(await cookieFor(asha), one)).status).toBe(403);
    expect((await save(teacher, [{ studentId: id(asha), obtained: 51 }])).status).toBe(400);
    const { user: outsider } = await createStudent({ ...CLASS, section: "Section 2", name: "Outsider" });
    expect((await save(teacher, [{ studentId: id(outsider), obtained: 10 }])).status).toBe(409);
    expect(await Marks.countDocuments()).toBe(0);
  });

  it("leaves last year's marks out of this year", async () => {
    await Marks.create({ studentId: id(asha), subject: "Maths", examType: "Unit Test", obtained: 5, max: 50, academicYear: academicYear - 1, term });
    await save(teacher, [{ studentId: id(asha), obtained: 40 }]);
    const marks = await call(myMarks, { cookie: await cookieFor(asha) });
    expect(marks.json.map((mark: { obtained: number }) => mark.obtained)).toEqual([40]);
    const cards = await call(getCards, { url: query(SCOPE), cookie: admin });
    expect(cards.json.find((row: { name: string }) => row.name === "Asha").card.obtained).toBe(40);
  });
});

describe("report cards", () => {
  beforeEach(async () => {
    await save(teacher, [{ studentId: id(asha), obtained: 40 }]);
  });

  it("is only open to an admin and the class teacher, and only an admin can publish", async () => {
    const open = (cookie: string) => call(getCards, { url: query(SCOPE), cookie });
    expect((await open(admin)).status).toBe(200);
    expect((await open(teacher)).status).toBe(200);
    expect((await open(stranger)).status).toBe(403);
    expect((await open(await cookieFor(asha))).status).toBe(403);
    expect((await call(publish, { method: "POST", cookie: teacher, body: SCOPE })).status).toBe(403);
  });

  it("publishes a fixed copy, skips students without marks and tells the family", async () => {
    const parent = await createParent([id(asha)]);
    const remark = { ...SCOPE, studentId: id(asha), remarks: "Works hard" };
    expect((await call(putRemarks, { method: "PUT", cookie: teacher, body: remark })).status).toBe(200);
    expect((await call(myCards, { cookie: await cookieFor(asha) })).json).toEqual([]);

    const result = await publishAll();
    expect(result.json).toEqual({ published: 1, withoutMarks: ["Ravi"] });
    expect((await publishAll()).json.published).toBe(0);

    await save(teacher, [{ studentId: id(asha), obtained: 10 }]);
    expect((await call(putRemarks, { method: "PUT", cookie: teacher, body: { ...remark, remarks: "Changed" } })).status).toBe(409);
    const [card] = (await call(myCards, { cookie: await cookieFor(asha) })).json;
    expect(card.card).toMatchObject({ obtained: 40, max: 50, pct: 80, grade: "B1", remarks: "Works hard", result: "Passed", classTeacher: "Maths Teacher" });
    expect(await ReportCard.countDocuments({ studentId: id(asha) })).toBe(1);

    const alerts = await Notification.find({ type: "report_card_published" });
    expect(alerts.map((alert) => String(alert.recipientUserId)).sort()).toEqual([id(asha), id(parent)].sort());
  });

  it("shows a parent only their own child's cards", async () => {
    await publishAll();
    const mum = await cookieFor(await createParent([id(asha)]));
    const cards = await call(childCards, { url: query({ child: id(asha) }), cookie: mum });
    expect(cards.json).toHaveLength(1);
    expect((await call(childCards, { url: query({ child: id(ravi) }), cookie: mum })).status).toBe(404);
  });

  it("can be unpublished by an admin, which is logged, then published again with new marks", async () => {
    await publishAll();
    const body = { studentId: id(asha), academicYear, term };
    expect((await call(unpublish, { method: "POST", cookie: teacher, body })).status).toBe(403);
    expect((await call(unpublish, { method: "POST", cookie: admin, body })).status).toBe(200);
    expect((await call(myCards, { cookie: await cookieFor(asha) })).json).toEqual([]);
    expect(await AuditLog.countDocuments({ entityType: "ReportCard", description: /Unpublished Asha/ })).toBe(1);
    await save(teacher, [{ studentId: id(asha), obtained: 10 }]);
    await publishAll();
    const [card] = (await call(myCards, { cookie: await cookieFor(asha) })).json;
    expect(card.card).toMatchObject({ obtained: 10, grade: "E", result: "Needs improvement in Maths" });
  });
});
