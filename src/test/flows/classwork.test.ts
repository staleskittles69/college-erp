import { describe, expect, it } from "vitest";
import Test from "@/models/Test";
import Notice from "@/models/Notice";
import Query from "@/models/Query";
import { setupTestDatabase } from "@/test/db";
import { call, cookieFor, createAdmin, createStudent, createTeacher } from "@/test/api";
import { GET as listTests, POST as createTest } from "@/app/api/tests/route";
import { DELETE as deleteTest, PUT as editTest } from "@/app/api/tests/[id]/route";
import { GET as listNotices, POST as postNotice } from "@/app/api/notices/route";
import { PATCH as editNotice } from "@/app/api/notices/[id]/route";
import { GET as listQueries, POST as sendQuery } from "@/app/api/queries/route";
import { PATCH as answerQuery } from "@/app/api/queries/[id]/route";

setupTestDatabase();

const teacherOf = (branch: string, year: number) => createTeacher({ teaching: [{ branch, year, sections: ["Section 1"] }] });

describe("tests and assignments", () => {
  it("teachers can only post to their classes, and only edit their own", async () => {
    const { user: teacher } = await teacherOf("CSE", 2);
    const { user: other } = await teacherOf("CSE", 2);
    const cookie = await cookieFor(teacher);
    const test = { subject: "DBMS", title: "Unit test 1", date: "2026-12-01", branch: "CSE", semester: 2, dueTime: "Period 3" };

    expect((await call(createTest, { method: "POST", cookie, body: { ...test, branch: "ECE" } })).status).toBe(403);
    const created = await call(createTest, { method: "POST", cookie, body: test });
    expect(created.status).toBe(200);

    const otherCookie = await cookieFor(other);
    expect((await call(editTest, { method: "PUT", cookie: otherCookie, params: { id: created.json._id }, body: test })).status).toBe(403);
    const edited = await call(editTest, { method: "PUT", cookie, params: { id: created.json._id }, body: { ...test, title: "Unit test 1 (moved)" } });
    expect(edited.json.title).toBe("Unit test 1 (moved)");

    expect((await call(createTest, { method: "POST", cookie, body: { ...test, dueTime: "whenever" } })).json.error).toMatch(/Time \/ Period/);
    expect((await call(deleteTest, { method: "DELETE", cookie, params: { id: created.json._id } })).status).toBe(200);
  });

  it("schedules a series in one go and shows students only their class's tests", async () => {
    const admin = await cookieFor(await createAdmin());
    const series = await call(createTest, {
      method: "POST",
      cookie: admin,
      body: { branch: "CSE", semester: 2, testType: "Mid Term", bulk: [{ subject: "DBMS", date: "2026-12-01" }, { subject: "OS", date: "2026-12-02" }] },
    });
    expect(series.json).toMatchObject({ success: true, count: 2 });
    await Test.create({ subject: "EM", title: "EM", date: new Date("2026-12-03"), branch: "ECE", semester: 2 });

    const { user } = await createStudent({ branch: "CSE", year: 2 });
    const seen = await call(listTests, { cookie: await cookieFor(user) });
    expect(seen.json.map((test: { subject: string }) => test.subject)).toEqual(["DBMS", "OS"]);

    const badRow = await call(createTest, { method: "POST", cookie: admin, body: { branch: "CSE", semester: 2, testType: "Quiz", bulk: [{ subject: "DBMS" }] } });
    expect(badRow.json.error).toBe("Row 1: subject and date are required");
  });
});

describe("notices", () => {
  it("targets students by branch/year, keeps staff notices from students, and pinning stays admin-only", async () => {
    const admin = await cookieFor(await createAdmin());
    await call(postNotice, { method: "POST", cookie: admin, body: { title: "All", body: "Everyone" } });
    await call(postNotice, { method: "POST", cookie: admin, body: { title: "ECE only", body: "x", targetBranch: "ECE" } });
    await call(postNotice, { method: "POST", cookie: admin, body: { title: "Staff room", body: "x", audience: "teachers" } });

    const { user } = await createStudent({ branch: "CSE", year: 2 });
    const seen = await call(listNotices, { cookie: await cookieFor(user) });
    expect(seen.json.map((notice: { title: string }) => notice.title)).toEqual(["All"]);

    const { user: teacher } = await teacherOf("CSE", 2);
    const teacherCookie = await cookieFor(teacher);
    const own = await call(postNotice, { method: "POST", cookie: teacherCookie, body: { title: "DBMS lab", body: "x", targetBranch: "CSE", targetYear: 2, pinned: true } });
    expect(own.json.pinned).toBe(false);
    expect((await call(editNotice, { method: "PATCH", cookie: teacherCookie, params: { id: own.json._id }, body: { pinned: true } })).status).toBe(403);
    expect(await Notice.countDocuments()).toBe(4);
  });
});

describe("queries", () => {
  it("a student can address their own class's teacher, and a resolve needs a reply", async () => {
    const { user: teacher } = await teacherOf("CSE", 2);
    const { user: stranger } = await teacherOf("ECE", 3);
    const { user } = await createStudent({ branch: "CSE", year: 2, section: "Section 1" });
    const cookie = await cookieFor(user);

    const toTeacher = await call(sendQuery, { method: "POST", cookie, body: { subject: "Doubt", message: "Q1", toTeacherUserId: teacher._id.toString() } });
    expect(toTeacher.json).toMatchObject({ toRole: "teacher", toName: teacher.name });
    const notMine = await call(sendQuery, { method: "POST", cookie, body: { subject: "Doubt", message: "Q2", toTeacherUserId: stranger._id.toString() } });
    expect(notMine.json.toRole).toBe("admin");

    const teacherCookie = await cookieFor(teacher);
    const inbox = await call(listQueries, { cookie: teacherCookie, url: "/api/queries?box=received" });
    expect(inbox.json).toHaveLength(1);

    const id = toTeacher.json._id;
    expect((await call(answerQuery, { method: "PATCH", cookie: teacherCookie, params: { id }, body: { status: "resolved" } })).status).toBe(400);
    const resolved = await call(answerQuery, { method: "PATCH", cookie: teacherCookie, params: { id }, body: { status: "resolved", reply: "See notes" } });
    expect(resolved.json).toMatchObject({ status: "resolved", reply: "See notes" });
    expect((await call(answerQuery, { method: "PATCH", cookie: await cookieFor(stranger), params: { id }, body: { status: "closed" } })).status).toBe(403);
    expect(await Query.countDocuments()).toBe(2);
  });
});
