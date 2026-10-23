import { describe, expect, it } from "vitest";
import User from "@/models/User";
import Student from "@/models/Student";
import Department from "@/models/Department";
import Attendance from "@/models/Attendance";
import { setupTestDatabase } from "@/test/db";
import { call, cookieFor, createAdmin, createStudent, createTeacher } from "@/test/api";
import { currentBatchYear } from "@/lib/utils/rollNumber";
import { POST as createStudentRoute } from "@/app/api/students/route";
import { DELETE, GET, PATCH } from "@/app/api/students/[id]/route";
import { GET as teacherView } from "@/app/api/teachers/students/[id]/route";
import { findSyncIssues } from "./repository";

setupTestDatabase();

const NEW_STUDENT = { name: "Asha Rao", password: "Str0ngPass!word", branch: "ME", semester: 1, section: "2" };

describe("creating a student", () => {
  it("generates the roll number from the batch year and the department's roll code", async () => {
    await Department.create({ slug: "me", name: "ME", label: "Mechanical", color: "x", rollCode: "MEC" });
    const admin = await cookieFor(await createAdmin());
    const first = await call(createStudentRoute, { method: "POST", cookie: admin, body: NEW_STUDENT });
    const second = await call(createStudentRoute, { method: "POST", cookie: admin, body: { ...NEW_STUDENT, name: "Ravi" } });

    const batch = String(currentBatchYear(1)).padStart(2, "0");
    expect(first.status).toBe(200);
    expect(first.json).toMatchObject({ rollNo: `${batch}MEC00001`, email: `${batch}mec00001@college.edu`, section: "Section 2", semester: 1 });
    expect(second.json.rollNo).toBe(`${batch}MEC00002`);

    const user = await User.findById(first.json.userId).lean();
    expect(user).toMatchObject({ branch: "ME", year: 1, section: "Section 2", rollNumber: 1, mustChangePassword: true });
  });

  it("rejects a weak password before creating anything", async () => {
    const admin = await cookieFor(await createAdmin());
    const result = await call(createStudentRoute, { method: "POST", cookie: admin, body: { ...NEW_STUDENT, password: "abc" } });
    expect(result.status).toBe(400);
    expect(await User.countDocuments({ role: "student" })).toBe(0);
  });
});

describe("editing a student", () => {
  it("moves the student's User and Student records together, with a fresh section serial", async () => {
    const admin = await cookieFor(await createAdmin());
    await createStudent({ branch: "CSE", year: 3, section: "Section 4", rollNumber: 1 });
    const { user } = await createStudent({ branch: "CSE", year: 2, section: "Section 1", rollNumber: 7 });

    const result = await call(PATCH, {
      method: "PATCH",
      cookie: admin,
      params: { id: user._id.toString() },
      body: { name: "Renamed", semester: 6, section: "Section 4" },
    });
    expect(result.status).toBe(200);
    expect(await User.findById(user._id).lean()).toMatchObject({ name: "Renamed", year: 3, section: "Section 4", rollNumber: 2 });
    expect(await Student.findOne({ userId: user._id }).lean()).toMatchObject({ name: "Renamed", semester: 6, section: "Section 4" });
    expect(await findSyncIssues()).toEqual([]);
  });

  it("changing the roll number changes the login email, and refuses one already in use", async () => {
    const admin = await cookieFor(await createAdmin());
    const { user } = await createStudent({ rollNo: "25CSE00010" });
    await createStudent({ rollNo: "25CSE00011" });

    const taken = await call(PATCH, { method: "PATCH", cookie: admin, params: { id: user._id.toString() }, body: { rollNo: "25CSE00011" } });
    expect(taken.status).toBe(400);

    const changed = await call(PATCH, { method: "PATCH", cookie: admin, params: { id: user._id.toString() }, body: { rollNo: "25cse00099" } });
    expect(changed.json.rollNo).toBe("25CSE00099");
    expect((await User.findById(user._id).lean<{ email: string }>())?.email).toBe("25cse00099@college.edu");
  });
});

describe("reading and deleting a student", () => {
  it("lets a student read only their own record", async () => {
    const own = await createStudent();
    const other = await createStudent();
    const cookie = await cookieFor(own.user);
    expect((await call(GET, { cookie, params: { id: own.user._id.toString() } })).status).toBe(200);
    expect((await call(GET, { cookie, params: { id: other.user._id.toString() } })).status).toBe(403);
  });

  it("deletes the accounts and the student's records", async () => {
    const admin = await cookieFor(await createAdmin());
    const { user } = await createStudent();
    await Attendance.create({ studentId: user._id, subject: "DBMS", date: new Date("2026-10-01"), period: 1, status: "present", markedBy: user._id });
    const result = await call(DELETE, { method: "DELETE", cookie: admin, params: { id: user._id.toString() } });
    expect(result.status).toBe(200);
    expect(await User.exists({ _id: user._id })).toBeNull();
    expect(await Student.exists({ userId: user._id })).toBeNull();
    expect(await Attendance.countDocuments()).toBe(0);
  });
});

describe("a teacher's view of a student", () => {
  it("is limited to classes the teacher teaches and leaves out admission data", async () => {
    const { user: teacherUser } = await createTeacher({ teaching: [{ branch: "CSE", year: 2, sections: ["Section 1"] }] });
    const own = await createStudent({ branch: "CSE", year: 2, section: "Section 1" });
    const other = await createStudent({ branch: "ECE", year: 2, section: "Section 1" });
    await Student.updateOne({ userId: own.user._id }, { personalDetails: { aadharNo: "1234", mobileNo: "99999" } });
    const cookie = await cookieFor(teacherUser);

    const allowed = await call(teacherView, { cookie, params: { id: own.user._id.toString() } });
    expect(allowed.status).toBe(200);
    expect(allowed.json.contact.student.mobile).toBe("99999");
    expect(JSON.stringify(allowed.json)).not.toContain("1234");

    expect((await call(teacherView, { cookie, params: { id: other.user._id.toString() } })).status).toBe(403);
  });
});
