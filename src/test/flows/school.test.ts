import { beforeEach, describe, expect, it, vi } from "vitest";

// Everything in this file runs as a school copy. Hoisted so it's set before any module loads.
vi.hoisted(() => {
  process.env.NEXT_PUBLIC_INSTITUTION_TYPE = "school";
});

import { setupTestDatabase } from "@/test/db";
import { call, cookieFor, createAdmin, createStudent, createTeacher } from "@/test/api";
import User, { type IUser } from "@/models/User";
import Student, { type IStudent } from "@/models/Student";
import Attendance from "@/models/Attendance";
import SectionMentor from "@/models/SectionMentor";
import { academicStartYear, formatRollNo } from "@/lib/utils/rollNumber";
import { classLabel, isClassInBranch, YEARS, yearFromSlug, yearSlug, yearsOf } from "@/lib/academics";
import { SCHOOL_STAGES } from "@/shared/departments";
import { getTourPlan } from "@/lib/tour-steps";
import { targetYear } from "@/server/yearEnd/service";
import { POST as addStudentRoute } from "@/app/api/students/route";
import { PATCH as editStudentRoute } from "@/app/api/students/[id]/route";
import { POST as markRoute } from "@/app/api/attendance/route";
import { POST as loginRoute } from "@/app/api/auth/login/route";
import { GET as meRoute } from "@/app/api/auth/me/route";
import { GET as reviewRoute, POST as moveRoute } from "@/app/api/admin/year-end/route";
import { GET as leaversRoute, POST as restoreRoute } from "@/app/api/admin/year-end/restore/route";

setupTestDatabase();

const on = (iso: string) => new Date(`${iso}T06:30:00Z`);
let admin: string;
beforeEach(async () => {
  admin = await cookieFor(await createAdmin());
});

describe("classes and stages", () => {
  it("puts every class in a stage and gives it its own address", () => {
    expect([...new Set(SCHOOL_STAGES.flatMap((stage) => stage.years))].sort((a, b) => a - b)).toEqual(YEARS);
    expect(YEARS.map((year) => yearFromSlug(yearSlug(year)))).toEqual(YEARS);
    expect([1, 3, 4, 15].map(classLabel)).toEqual(["Nursery", "UKG", "Class 1", "Class 12"]);
    expect(yearsOf("PRIMARY")).toEqual([4, 5, 6, 7, 8]);
    expect(isClassInBranch("PRIMARY", 14)).toBe(false);
  });

  it("starts the year in April and uses the joining year in roll numbers", () => {
    expect(academicStartYear(on("2027-03-31"))).toBe(2026);
    expect(academicStartYear(on("2027-04-01"))).toBe(2027);
    expect(formatRollNo("PRIMARY", 8, 3, on("2026-10-01"))).toBe("26PRI00003");
  });

  it("refuses a class outside its stage when adding or moving a student", async () => {
    const body = { name: "Asha", password: "maple7river42", branch: "PRIMARY", semester: 27, section: "Section 1" };
    expect((await call(addStudentRoute, { method: "POST", cookie: admin, body })).status).toBe(400);
    const added = await call(addStudentRoute, { method: "POST", cookie: admin, body: { ...body, semester: 15 } });
    expect(added.status).toBeLessThan(300);
    const userId = String(added.json.userId);
    expect((await User.findById(userId))?.placedFor).toBe(academicStartYear());
    const moved = await call(editStudentRoute, { method: "PATCH", cookie: admin, params: { id: userId }, body: { semester: 27 } });
    expect(moved.status).toBe(400);
  });

  it("leaves no college wording in the tours", () => {
    // Only the words people read, not element names or page addresses.
    const words: string[] = [];
    JSON.stringify((["admin", "teacher", "student"] as const).map(getTourPlan), (key, value) => {
      if (key === "title" || key === "description") words.push(value);
      return value;
    });
    expect(words.length).toBeGreaterThan(50);
    const text = words.join("\n");
    expect(text.match(/\b(college|branch|branches|semester|mentor)\b.{0,40}/gi) ?? []).toEqual([]);
  });
});

describe("daily attendance", () => {
  it("is taken by the class teacher only, as one record a day", async () => {
    const teaching = [{ branch: "PRIMARY", year: 8, sections: ["Section 1"] }];
    const [classTeacher, other] = [await createTeacher({ teaching }), await createTeacher({ teaching })];
    await SectionMentor.create({ branch: "PRIMARY", year: 8, section: "Section 1", teacherUserId: classTeacher.user._id, teacherName: "T" });
    const { user } = await createStudent({ branch: "PRIMARY", year: 8 });
    const mark = async (teacher: typeof other, status: string, subject: string, period: number) =>
      call(markRoute, {
        method: "POST",
        cookie: await cookieFor(teacher.user),
        body: { subject, period, date: "2026-10-05", bulk: [{ studentId: String(user._id), status }] },
      });

    expect((await mark(other, "present", "Maths", 2)).status).toBe(403);
    expect((await mark(classTeacher, "present", "Maths", 2)).status).toBeLessThan(300);
    expect((await mark(classTeacher, "absent", "English", 3)).status).toBeLessThan(300);
    const saved = await Attendance.find({ studentId: user._id }).lean();
    expect(saved.map(({ subject, period, status }) => ({ subject, period, status }))).toEqual([
      { subject: "Daily attendance", period: 1, status: "absent" },
    ]);
  });
});

describe("year end", () => {
  const review = (branch: string, year: number) =>
    call(reviewRoute, { cookie: admin, url: `/api/admin/year-end?branch=${branch}&year=${year}&section=Section%201` });
  const move = (branch: string, year: number, moves: [{ _id: unknown }, string][]) =>
    call(moveRoute, {
      method: "POST",
      cookie: admin,
      body: { branch, year, section: "Section 1", moves: moves.map(([user, outcome]) => ({ userId: String(user._id), outcome })) },
    });
  const place = async (user: { _id: unknown }) => {
    const [account, student] = await Promise.all([User.findById(user._id).lean<IUser>(), Student.findOne({ userId: user._id }).lean<IStudent>()]);
    return [account?.branch, account?.year, student?.branch, student?.semester];
  };

  it("prepares this year's classes until October, then next year's", () => {
    expect(targetYear(on("2027-03-20"))).toBe(2027);
    expect(targetYear(on("2027-05-20"))).toBe(2027);
    expect(targetYear(on("2027-10-02"))).toBe(2028);
  });

  it("moves a class up, keeps back those staying, and does nothing the second time", async () => {
    const [a, b] = [(await createStudent({ branch: "PRIMARY", year: 8 })).user, (await createStudent({ branch: "PRIMARY", year: 8 })).user];
    expect((await review("PRIMARY", 8)).json.students).toHaveLength(2);
    const moves: [{ _id: unknown }, string][] = [[a, "MIDDLE"], [b, "stay"]];
    expect((await move("PRIMARY", 8, moves)).json).toEqual({ moved: 1, stayed: 1, left: 0 });
    expect(await place(a)).toEqual(["MIDDLE", 9, "MIDDLE", 17]);
    expect(await place(b)).toEqual(["PRIMARY", 8, "PRIMARY", 15]);

    expect((await move("PRIMARY", 8, moves)).json).toEqual({ moved: 0, stayed: 0, left: 0 });
    expect((await review("MIDDLE", 9)).json.students).toEqual([]);
    expect(await place(a)).toEqual(["MIDDLE", 9, "MIDDLE", 17]);
  });

  it("makes the higher class go first", async () => {
    const lower = (await createStudent({ branch: "PRIMARY", year: 7 })).user;
    const upper = (await createStudent({ branch: "PRIMARY", year: 8 })).user;
    expect((await review("PRIMARY", 7)).json.blockedBy).toBe("Class 5");
    expect((await move("PRIMARY", 7, [[lower, "PRIMARY"]])).status).toBe(409);
    await move("PRIMARY", 8, [[upper, "MIDDLE"]]);
    expect((await move("PRIMARY", 7, [[lower, "PRIMARY"]])).json.moved).toBe(1);
  });

  it("asks for a stream going into Class 11 and keeps it for Class 12", async () => {
    const { user } = await createStudent({ branch: "SECONDARY", year: 13 });
    const values = async (branch: string, year: number) => (await review(branch, year)).json.outcomes.map((o: { value: string }) => o.value);
    expect(await values("SECONDARY", 13)).toEqual(["SCIENCE", "COMMERCE", "HUMANITIES", "stay"]);
    expect(await values("SCIENCE", 14)).toEqual(["SCIENCE", "stay"]);
    expect((await move("SECONDARY", 13, [[user, "MIDDLE"]])).status).toBe(400);
    await move("SECONDARY", 13, [[user, "COMMERCE"]]);
    expect(await place(user)).toEqual(["COMMERCE", 14, "COMMERCE", 27]);
  });

  it("closes a leaver's login, keeps their record, and can bring them back", async () => {
    const { user, student } = await createStudent({ branch: "SCIENCE", year: 15 });
    const session = await cookieFor({ _id: user._id, role: "student" });
    expect((await move("SCIENCE", 15, [[user, "left"]])).json.left).toBe(1);

    expect((await call(meRoute, { cookie: session })).status).toBe(401);
    const login = () => call(loginRoute, { method: "POST", body: { email: user.email, password: "password123" } });
    expect((await login()).status).toBe(403);
    expect(await Student.exists({ _id: student._id })).toBeTruthy();
    expect((await call(leaversRoute, { cookie: admin })).json).toMatchObject([{ name: user.name, lastClass: "Class 12 Section 1" }]);

    expect((await call(restoreRoute, { method: "POST", cookie: admin, body: { userId: String(user._id) } })).status).toBe(200);
    expect((await login()).status).toBe(200);
  });

  it("is for admins only", async () => {
    const { user } = await createTeacher();
    expect((await call(reviewRoute, { cookie: await cookieFor(user), url: "/api/admin/year-end?branch=PRIMARY&year=8&section=Section%201" })).status).toBe(403);
  });
});
