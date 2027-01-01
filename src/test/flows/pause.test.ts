import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setupTestDatabase } from "@/test/db";
import { call, cookieFor, createAdmin, createParent, createStudent, createTeacher } from "@/test/api";
import { connectPlatform, makeKey, signInstruction, TestKey } from "@/test/platform";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { POST as changePassword } from "@/app/api/auth/change-password/route";
import { DELETE as pushOff, POST as pushOn } from "@/app/api/push/subscribe/route";
import { GET as platformStatus } from "@/app/api/platform/status/route";
import { ROLES } from "@/lib/authConfig";
import PlatformConfig, { SiteStatus } from "@/models/PlatformConfig";
import Session from "@/models/Session";
import { route } from "@/server/http/route";
import { forgetSettings } from "@/server/platform/settings";

setupTestDatabase();

let key: TestKey;
beforeAll(async () => {
  key = await makeKey();
});
beforeEach(() => connectPlatform(key));
afterEach(() => vi.unstubAllEnvs());

async function setStatus(status: SiteStatus, message = "") {
  await PlatformConfig.findByIdAndUpdate("current", { $set: { plan: "premium", status, message }, $inc: { version: 1 } }, { upsert: true });
  forgetSettings();
}

async function everyRole() {
  const { student, user } = await createStudent();
  const { user: teacher } = await createTeacher();
  const parent = await createParent([student._id]);
  return { admin: await createAdmin(), accountant: await createAdmin({ role: "accountant" }), teacher, student: user, parent: "user" in parent ? parent.user : parent };
}

const handler = route({ roles: ROLES }, async () => ({ ok: true }));
const logIn = (email: string) => call(login, { method: "POST", url: "/api/auth/login", body: { email, password: "password123" } });

describe("pausing a site", () => {
  it.each(ROLES)("limits a %s and lets them back in afterwards", async (role) => {
    await setStatus("active");
    const cookie = await cookieFor((await everyRole())[role]);
    const both = async () => [
      (await call(handler, { url: "/api/notices", cookie })).status,
      (await call(handler, { method: "POST", url: "/api/notices", body: {}, cookie })).status,
    ];
    expect(await both()).toEqual([200, 200]);
    await setStatus("viewOnly");
    expect(await both()).toEqual([200, 403]);
    await setStatus("suspended");
    expect(await both()).toEqual([403, 403]);
    await setStatus("active");
    expect(await both()).toEqual([200, 200]);
  });

  it("view only still allows logging in and out", async () => {
    await setStatus("viewOnly");
    const admin = await createAdmin();
    expect((await logIn(admin.email)).status).toBe(200);
    expect((await call(logout, { method: "POST", url: "/api/auth/logout", cookie: await cookieFor(admin) })).status).toBe(200);
  });

  it("view only allows a password change only when the account has to make one", async () => {
    await setStatus("viewOnly");
    const change = async (user: Awaited<ReturnType<typeof createAdmin>>) =>
      call(changePassword, {
        method: "POST",
        url: "/api/auth/change-password",
        cookie: await cookieFor(user),
        body: { currentPassword: "password123", newPassword: "Brand-new-pass-42" },
      });
    expect((await change(await createAdmin())).status).toBe(403);
    expect((await change(await createAdmin({ email: "new.admin@college.edu", mustChangePassword: true }))).status).toBe(200);
  });

  it("view only lets notifications be turned off but not on", async () => {
    await setStatus("viewOnly");
    const cookie = await cookieFor(await createAdmin());
    const body = { endpoint: "https://push.example.com/abc" };
    expect((await call(pushOff, { method: "DELETE", url: "/api/push/subscribe", body, cookie })).status).toBe(200);
    expect((await call(pushOn, { method: "POST", url: "/api/push/subscribe", body, cookie })).status).toBe(403);
  });

  it("suspended refuses logins with the panel's message, and still answers the panel", async () => {
    await setStatus("suspended", "Closed for maintenance");
    const admin = await createAdmin();
    const { status, json } = await logIn(admin.email);
    expect(status).toBe(403);
    expect(json.error).toBe("Closed for maintenance");
    expect(await Session.countDocuments({ userId: admin._id })).toBe(0);
    const token = await signInstruction(key, { act: "status" });
    expect((await call(platformStatus, { url: "/api/platform/status", headers: { authorization: `Bearer ${token}` } })).status).toBe(200);
  });
});
