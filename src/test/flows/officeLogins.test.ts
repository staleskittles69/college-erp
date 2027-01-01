import { describe, expect, it, vi } from "vitest";

// A real school's copy: on the demo site these can't be changed (tested at the end).
vi.hoisted(() => {
  delete process.env.NEXT_PUBLIC_DEMO;
});

import { setupTestDatabase } from "@/test/db";
import { call, cookieFor, createAdmin, createTeacher } from "@/test/api";
import { POST as login } from "@/app/api/auth/login/route";
import { GET as list, POST as add } from "@/app/api/admin/office-logins/route";
import { DELETE as remove } from "@/app/api/admin/office-logins/[id]/route";
import AuditLog from "@/models/AuditLog";
import Session from "@/models/Session";
import User from "@/models/User";

setupTestDatabase();

const ravi = { name: "Ravi", email: "Ravi@Hill.in", role: "accountant" };

describe("office logins", () => {
  it("adds an accountant with a one-time password", async () => {
    const cookie = await cookieFor(await createAdmin());
    const { status, json } = await call(add, { method: "POST", cookie, body: ravi });
    expect(status).toBe(201);
    expect((await call(login, { method: "POST", body: { email: "ravi@hill.in", password: json.plainPassword } })).status).toBe(200);
    expect(await User.findById(json.id).lean()).toMatchObject({ role: "accountant", mustChangePassword: true });
    expect((await call(list, { cookie })).json.map((row: { role: string }) => row.role)).toEqual(["accountant", "admin"]);
    expect(JSON.stringify(await AuditLog.find().lean())).not.toContain(json.plainPassword);
    expect((await call(add, { method: "POST", cookie, body: ravi })).status).toBe(400);
  });

  it("can't be used to make or remove other kinds of login", async () => {
    const cookie = await cookieFor(await createAdmin());
    const { user: teacher } = await createTeacher();
    expect((await call(add, { method: "POST", cookie, body: { ...ravi, role: "support" } })).status).toBe(400);
    expect((await call(remove, { method: "DELETE", cookie, params: { id: teacher._id.toString() } })).status).toBe(404);
    expect(await User.exists({ _id: teacher._id })).toBeTruthy();
  });

  it("removes another admin and ends their sessions, but never your own login", async () => {
    const admin = await createAdmin();
    const other = await createAdmin();
    await cookieFor(other);
    const cookie = await cookieFor(admin);
    expect((await call(remove, { method: "DELETE", cookie, params: { id: admin._id.toString() } })).status).toBe(400);
    expect((await call(remove, { method: "DELETE", cookie, params: { id: other._id.toString() } })).status).toBe(200);
    expect(await Session.countDocuments({ userId: other._id })).toBe(0);
    expect(await User.countDocuments({ role: "admin" })).toBe(1);
  });

  it("is only for admins", async () => {
    const cookie = await cookieFor(await createAdmin({ role: "accountant" }));
    expect((await call(list, { cookie })).status).toBe(403);
    expect((await call(add, { method: "POST", cookie, body: { ...ravi, role: "admin" } })).status).toBe(403);
  });

  it("is locked on the demo site", async () => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_DEMO", "1");
    const { addOfficeLogin, removeOfficeLogin } = await import("@/server/officeLogins/service");
    const actor = { userId: "64b000000000000000000001", role: "admin" as const, sid: "s" };
    await expect(addOfficeLogin(actor, { name: "A", email: "a@b.in", role: "admin" })).rejects.toThrow("demo site");
    await expect(removeOfficeLogin(actor, "64b000000000000000000002")).rejects.toThrow("demo site");
    vi.unstubAllEnvs();
  });
});
