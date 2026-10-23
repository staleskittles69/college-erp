import { describe, expect, it } from "vitest";
import User from "@/models/User";
import Teacher from "@/models/Teacher";
import Subject from "@/models/Subject";
import SectionMentor from "@/models/SectionMentor";
import { setupTestDatabase } from "@/test/db";
import { call, cookieFor, createAdmin, createTeacher } from "@/test/api";
import { POST } from "@/app/api/teachers/route";
import { DELETE, PATCH } from "@/app/api/teachers/[id]/route";

setupTestDatabase();

describe("teachers", () => {
  it("creates a teacher who must change the generated password", async () => {
    const admin = await cookieFor(await createAdmin());
    const result = await call(POST, { method: "POST", cookie: admin, body: { name: "Dr. Iyer", email: " IYER@College.edu ", department: "cse" } });
    expect(result.status).toBe(200);
    expect(result.json.plainPassword).toEqual(expect.any(String));
    expect(await User.findOne({ email: "iyer@college.edu" }).lean()).toMatchObject({ role: "teacher", mustChangePassword: true });

    const again = await call(POST, { method: "POST", cookie: admin, body: { name: "Other", email: "iyer@college.edu", department: "cse" } });
    expect(again.json.error).toBe("Email already registered");
  });

  it("renaming a teacher renames their login account too", async () => {
    const admin = await cookieFor(await createAdmin());
    const { user, teacher } = await createTeacher({ name: "Old Name" });
    const result = await call(PATCH, { method: "PATCH", cookie: admin, params: { id: teacher._id.toString() }, body: { name: "New Name" } });
    expect(result.json.name).toBe("New Name");
    expect((await User.findById(user._id).lean<{ name: string }>())?.name).toBe("New Name");
  });

  it("rejects malformed class assignments", async () => {
    const admin = await cookieFor(await createAdmin());
    const { teacher } = await createTeacher();
    const result = await call(PATCH, {
      method: "PATCH",
      cookie: admin,
      params: { id: teacher._id.toString() },
      body: { teaching: [{ branch: "CSE", year: 9, sections: [] }] },
    });
    expect(result.status).toBe(400);
  });

  it("deleting a teacher removes the accounts, subject links and mentorships", async () => {
    const admin = await cookieFor(await createAdmin());
    const { user, teacher } = await createTeacher();
    await Subject.create({ name: "DBMS", department: "cse", teacherIds: [teacher._id] });
    await SectionMentor.create({ branch: "CSE", year: 2, section: "Section 1", teacherUserId: user._id, teacherName: teacher.name });

    const result = await call(DELETE, { method: "DELETE", cookie: admin, params: { id: teacher._id.toString() } });
    expect(result.status).toBe(200);
    expect(await Teacher.exists({ _id: teacher._id })).toBeNull();
    expect(await User.exists({ _id: user._id })).toBeNull();
    expect((await Subject.findOne().lean<{ teacherIds: unknown[] }>())?.teacherIds).toEqual([]);
    expect(await SectionMentor.countDocuments()).toBe(0);
  });
});
