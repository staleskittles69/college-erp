import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_INSTITUTION_TYPE = "school";
});

import DiaryEntry from "@/models/DiaryEntry";
import Notification from "@/models/Notification";
import SectionMentor from "@/models/SectionMentor";
import Subject from "@/models/Subject";
import { collegeDateISO } from "@/lib/utils";
import { DELETE as removeEntry, GET as teacherDiary, POST as addEntry } from "@/app/api/diary/route";
import { GET as childDiary } from "@/app/api/parents/me/diary/route";
import { GET as myDiary } from "@/app/api/students/me/diary/route";
import { call, cookieFor, createParent, createStudent, createTeacher } from "@/test/api";
import { setupTestDatabase } from "@/test/db";

setupTestDatabase();

const CLASS = { branch: "PRIMARY", year: 8, section: "Section 1" };
const day = (offset: number) => collegeDateISO(new Date(Date.now() + offset * 86400000));
const query = (values: Record<string, unknown>) => `http://localhost/api?${new URLSearchParams(Object.entries(values).map(([k, v]) => [k, String(v)]))}`;
const homework = (extra = {}) => ({ ...CLASS, date: day(0), kind: "homework", subject: "Maths", body: "Page 12, sums 1 to 5", dueDate: day(1), ...extra });

let teacher: string, stranger: string, classTeacher: string;
let asha: { _id: unknown }, other: { _id: unknown };

beforeEach(async () => {
  const maths = await createTeacher({ department: "primary", teaching: [{ branch: "PRIMARY", year: 8, sections: ["Section 1"] }], name: "Maths Teacher" });
  const mentor = await createTeacher({ department: "primary", teaching: [], name: "Class Teacher" });
  const outsider = await createTeacher({ department: "primary", teaching: [], name: "Outsider" });
  await Subject.create({ name: "Maths", department: "primary", teacherIds: [maths.teacher._id] });
  await SectionMentor.create({ ...CLASS, teacherUserId: mentor.user._id, teacherName: "Class Teacher" });
  [teacher, classTeacher, stranger] = await Promise.all([maths, mentor, outsider].map(({ user }) => cookieFor(user)));
  asha = (await createStudent({ ...CLASS, name: "Asha" })).user;
  other = (await createStudent({ ...CLASS, section: "Section 2", name: "Other" })).user;
});

const add = (cookie: string, body: object) => call(addEntry, { method: "POST", cookie, body });

describe("diary", () => {
  it("lets subject and class teachers write, and nobody else", async () => {
    expect((await add(teacher, homework())).status).toBe(200);
    expect((await add(classTeacher, homework({ kind: "note", subject: "", body: "Trip on Friday" }))).status).toBe(200);
    expect((await add(stranger, homework())).status).toBe(403);
    expect((await add(classTeacher, homework())).status).toBe(403); // a subject they don't teach
    expect((await add(await cookieFor(asha as never), homework())).status).toBe(403);
    expect(await DiaryEntry.countDocuments()).toBe(2);
  });

  it("refuses empty text, future days, old days and a due date before the entry", async () => {
    for (const extra of [{ body: " " }, { date: day(1) }, { date: day(-8) }, { dueDate: day(-1) }]) {
      expect([extra, (await add(teacher, homework(extra))).status]).toEqual([extra, 400]);
    }
    expect(await DiaryEntry.countDocuments()).toBe(0);
  });

  it("shows only the class's own diary to students and parents, and notifies them", async () => {
    const parent = await createParent([String(asha._id)]);
    await add(teacher, homework());
    const mine = await call(myDiary, { cookie: await cookieFor(asha as never) });
    expect(mine.json.entries).toHaveLength(1);
    expect(mine.json.entries[0]).toMatchObject({ body: "Page 12, sums 1 to 5", teacherName: "Maths Teacher" });
    expect(mine.json.entries[0]).not.toHaveProperty("teacherUserId");
    expect((await call(myDiary, { cookie: await cookieFor(other as never) })).json.entries).toEqual([]);

    const cookie = await cookieFor(parent);
    expect((await call(childDiary, { url: query({ child: asha._id }), cookie })).json.entries).toHaveLength(1);
    expect((await call(childDiary, { url: query({ child: other._id }), cookie })).status).toBe(404);
    const alerts = await Notification.find({ type: "diary_posted" });
    expect(alerts.map((alert) => String(alert.recipientUserId)).sort()).toEqual([String(asha._id), String(parent._id)].sort());
  });

  it("only lets the author delete an entry", async () => {
    const { json } = await add(teacher, homework());
    const list = async (cookie: string) => (await call(teacherDiary, { url: query(CLASS), cookie })).json.entries[0].mine;
    expect([await list(teacher), await list(classTeacher)]).toEqual([true, false]);
    const remove = (cookie: string) => call(removeEntry, { method: "DELETE", url: query({ id: json.id }), cookie });
    expect((await remove(classTeacher)).status).toBe(404);
    expect((await remove(teacher)).status).toBe(200);
    expect((await call(teacherDiary, { url: query(CLASS), cookie: stranger })).status).toBe(403);
  });
});
