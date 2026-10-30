import { describe, expect, it } from "vitest";
import User from "@/models/User";
import { DEMO_ACCOUNT_LOCKED, isDemoAccount } from "@/lib/demoAccounts";
import { setupTestDatabase } from "@/test/db";
import { call, cookieFor, createAdmin, createStudent, createTeacher } from "@/test/api";
import { POST as changePassword } from "@/app/api/auth/change-password/route";
import { POST as revokeAll } from "@/app/api/auth/sessions/revoke-all/route";
import { GET as me } from "@/app/api/auth/me/route";
import { PATCH as editStudent, DELETE as deleteStudent } from "@/app/api/students/[id]/route";
import { PATCH as editTeacher, DELETE as deleteTeacher } from "@/app/api/teachers/[id]/route";

setupTestDatabase();

const NEW_PASSWORD = "A-much-Better-pass-42";

async function demoTeacher() {
  const { user, teacher } = await createTeacher();
  await User.updateOne({ _id: user._id }, { email: "drrameshiyer.cse@college.edu" });
  return { user, teacher };
}

describe("isDemoAccount", () => {
  it("matches the demo logins, including the student's stored email", () => {
    expect(isDemoAccount("ADMIN@college.edu")).toBe(true);
    expect(isDemoAccount("25CSE00001")).toBe(true);
    expect(isDemoAccount("25cse00001@college.edu")).toBe(true);
    expect(isDemoAccount("25cse00002@college.edu")).toBe(false);
    expect(isDemoAccount(undefined)).toBe(false);
  });
});

describe("shared demo accounts", () => {
  it("can't change their own password or sign out other visitors", async () => {
    const demoAdmin = await createAdmin({ email: "admin@college.edu" });
    const cookie = await cookieFor(demoAdmin);

    const changed = await call(changePassword, { method: "POST", cookie, body: { currentPassword: "password123", newPassword: NEW_PASSWORD } });
    expect(changed.status).toBe(403);
    expect(changed.json.error).toBe(DEMO_ACCOUNT_LOCKED);

    const otherVisitor = await cookieFor(demoAdmin);
    expect((await call(revokeAll, { method: "POST", cookie })).status).toBe(403);
    expect((await call(me, { cookie: otherVisitor })).status).toBe(200);
  });

  it("can't have their password reset, roll number changed or account deleted by an admin", async () => {
    const cookie = await cookieFor(await createAdmin());
    const { user: student } = await createStudent({ rollNo: "25CSE00001" });
    const { teacher } = await demoTeacher();
    const studentParams = { id: student._id.toString() };
    const teacherParams = { id: teacher._id.toString() };

    expect((await call(editStudent, { method: "PATCH", cookie, params: studentParams, body: { newPassword: NEW_PASSWORD } })).status).toBe(403);
    expect((await call(editStudent, { method: "PATCH", cookie, params: studentParams, body: { rollNo: "25CSE00099" } })).status).toBe(403);
    expect((await call(deleteStudent, { method: "DELETE", cookie, params: studentParams })).status).toBe(403);
    expect((await call(editTeacher, { method: "PATCH", cookie, params: teacherParams, body: { newPassword: NEW_PASSWORD } })).status).toBe(403);
    expect((await call(deleteTeacher, { method: "DELETE", cookie, params: teacherParams })).status).toBe(403);

    // Other edits still work, so the demo admin can show off the student page.
    expect((await call(editStudent, { method: "PATCH", cookie, params: studentParams, body: { name: "Renamed" } })).status).toBe(200);
    expect(await User.exists({ _id: student._id })).toBeTruthy();
  });

  it("leaves ordinary accounts alone", async () => {
    const cookie = await cookieFor(await createAdmin());
    const { user: student } = await createStudent({ rollNo: "25CSE00042" });
    const params = { id: student._id.toString() };
    expect((await call(editStudent, { method: "PATCH", cookie, params, body: { newPassword: NEW_PASSWORD } })).status).toBe(200);
    expect((await call(deleteStudent, { method: "DELETE", cookie, params })).status).toBe(200);
  });
});
