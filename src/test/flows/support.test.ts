import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setupTestDatabase } from "@/test/db";
import { call, cookieFor, createAdmin, createTeacher } from "@/test/api";
import { connectPlatform, makeKey, signInstruction, TestKey } from "@/test/platform";
import { DELETE as withdraw, GET as consent, POST as allow } from "@/app/api/admin/support-access/route";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { GET as me } from "@/app/api/auth/me/route";
import { GET as platformStatus } from "@/app/api/platform/status/route";
import { POST as startVisit } from "@/app/api/platform/support/route";
import { AUTH_COOKIE, ROLES } from "@/lib/authConfig";
import AuditLog from "@/models/AuditLog";
import PlatformConfig, { SiteStatus } from "@/models/PlatformConfig";
import Session from "@/models/Session";
import SupportConsent from "@/models/SupportConsent";
import User from "@/models/User";
import { route } from "@/server/http/route";
import { forgetSettings } from "@/server/platform/settings";

setupTestDatabase();

let key: TestKey;
let otherKey: TestKey;
let adminCookie: string;
beforeAll(async () => {
  [key, otherKey] = await Promise.all([makeKey(), makeKey()]);
});
beforeEach(async () => {
  forgetSettings();
  connectPlatform(key);
  adminCookie = await cookieFor(await createAdmin());
});
afterEach(() => vi.unstubAllEnvs());

const URL = "/api/admin/support-access";
const allowVisits = () => call(allow, { method: "POST", url: URL, cookie: adminCookie });
const withdrawVisits = () => call(withdraw, { method: "DELETE", url: URL, cookie: adminCookie });
const ticket = (options: Partial<Parameters<typeof signInstruction>[1]> = {}, signer = key) =>
  signInstruction(signer, { act: "support", claims: { who: "Olive Owner", why: "Fees page looks wrong" }, ...options });
const exchange = async (token?: string) =>
  call(startVisit, {
    method: "POST",
    url: "/api/platform/support",
    headers: { authorization: `Bearer ${token ?? (await ticket())}` },
  });

async function visit() {
  const { status, response } = await exchange();
  expect(status).toBe(200);
  const cookie = response.headers.get("set-cookie")!.split(";")[0];
  expect(cookie.startsWith(`${AUTH_COOKIE}=`)).toBe(true);
  return cookie;
}

async function setStatus(status: SiteStatus) {
  await PlatformConfig.findByIdAndUpdate("current", { $set: { plan: "premium", status, message: "" }, $inc: { version: 1 } }, { upsert: true });
  forgetSettings();
}

const handler = route({ roles: ["admin"] }, async () => ({ ok: true }));
const read = async (cookie: string) => (await call(handler, { url: "/api/students", cookie })).status;
const entries = async () => (await AuditLog.find({ entityType: "Support access" }).sort({ _id: 1 }).lean()).map((entry) => entry.description);

describe("allowing support visits", () => {
  it("is off until an admin allows it, and lasts 24 hours", async () => {
    expect((await call(consent, { url: URL, cookie: adminCookie })).json).toMatchObject({ connected: true, allowedUntil: null });
    const { json } = await allowVisits();
    const hours = (new Date(json.allowedUntil).getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(23.9);
    expect(hours).toBeLessThanOrEqual(24);
  });

  it("is only for admins, and only on a connected copy", async () => {
    const teacher = await cookieFor((await createTeacher()).user);
    expect((await call(allow, { method: "POST", url: URL, cookie: teacher })).status).toBe(403);
    vi.stubEnv("PLATFORM_PUBLIC_KEY", "");
    expect((await allowVisits()).status).toBe(403);
  });

  it("is reported to the panel", async () => {
    const report = async () => {
      const token = await signInstruction(key, { act: "status" });
      return (await call(platformStatus, { url: "/api/platform/status", headers: { authorization: `Bearer ${token}` } })).json.support;
    };
    expect(await report()).toEqual({ allowedUntil: null });
    const { json } = await allowVisits();
    expect(await report()).toEqual({ allowedUntil: json.allowedUntil });
  });
});

describe("starting a support visit", () => {
  it("needs permission that hasn't run out", async () => {
    expect((await exchange()).status).toBe(403);
    await allowVisits();
    await SupportConsent.updateOne({}, { allowedUntil: new Date(Date.now() - 1000) });
    expect((await exchange()).status).toBe(403);
    expect(await Session.countDocuments({ support: true })).toBe(0);
  });

  it("refuses bad tickets", async () => {
    await allowVisits();
    const past = Math.floor(Date.now() / 1000) - 120;
    const bad = [ticket({}, otherKey), ticket({ aud: "inst-2" }), ticket({ act: "config" }), ticket({ issuedAt: past })];
    for (const token of bad) expect((await exchange(await token)).status).toBe(401);
    expect((await exchange(await ticket({ claims: { who: "Olive Owner" } }))).status).toBe(400);
  });

  it("works once per ticket", async () => {
    await allowVisits();
    const token = await ticket();
    const results = await Promise.all([exchange(token), exchange(token)]);
    expect(results.map((result) => result.status).sort()).toEqual([200, 401]);
  });

  it("is refused while the site is suspended", async () => {
    await allowVisits();
    await setStatus("suspended");
    expect((await exchange()).status).toBe(403);
  });
});

describe("during a support visit", () => {
  beforeEach(async () => void (await allowVisits()));

  it("everything can be read and nothing changed", async () => {
    const cookie = await visit();
    expect(await read(cookie)).toBe(200);
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      expect((await call(handler, { method, url: "/api/students", body: {}, cookie })).status).toBe(403);
    }
    // Including the visit's own permission.
    expect((await call(allow, { method: "POST", url: URL, cookie })).status).toBe(403);
    expect((await call(withdraw, { method: "DELETE", url: URL, cookie })).status).toBe(403);
  });

  it("the banner knows when it ends, within 30 minutes", async () => {
    const { json } = await call(me, { url: "/api/auth/me", cookie: await visit() });
    const user = json.user ?? json;
    expect(user).toMatchObject({ role: "admin", name: "ERP Support" });
    const minutes = (new Date(user.supportEndsAt).getTime() - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(29);
    expect(minutes).toBeLessThanOrEqual(30);
  });

  it("ends no later than the permission does", async () => {
    const soon = new Date(Date.now() + 5 * 60_000);
    await SupportConsent.updateOne({}, { allowedUntil: soon });
    await visit();
    const session = await Session.findOne({ support: true }).lean<{ expiresAt: Date }>();
    expect(session!.expiresAt.getTime()).toBeLessThanOrEqual(soon.getTime());
  });

  it("stops when it runs out, or when the permission does", async () => {
    let cookie = await visit();
    await Session.updateOne({ support: true }, { expiresAt: new Date(Date.now() - 1000) });
    expect(await read(cookie)).toBe(401);
    cookie = await visit();
    expect(await read(cookie)).toBe(200);
    await SupportConsent.updateOne({}, { allowedUntil: new Date(Date.now() - 1000) });
    expect(await read(cookie)).toBe(401);
  });

  it("stops when an admin withdraws permission, even if it's given again", async () => {
    const cookie = await visit();
    const session = await Session.findOne({ support: true }).lean<{ expiresAt: Date }>();
    expect((await withdrawVisits()).status).toBe(200);
    expect(await read(cookie)).toBe(401);
    await allowVisits();
    // As if the session had been created at the very moment permission was withdrawn.
    await Session.collection.insertOne(session as never);
    expect(await read(cookie)).toBe(401);
  });

  it("stops when a new visit starts, when the site is suspended or disconnected", async () => {
    const first = await visit();
    const second = await visit();
    expect([await read(first), await read(second)]).toEqual([401, 200]);
    await setStatus("suspended");
    expect(await read(second)).toBe(403);
    await setStatus("active");
    vi.stubEnv("PLATFORM_PUBLIC_KEY", "");
    expect(await read(second)).toBe(401);
  });

  it("an admin can still withdraw permission while the site is view only", async () => {
    await setStatus("viewOnly");
    const cookie = await visit();
    expect((await withdrawVisits()).status).toBe(200);
    expect(await read(cookie)).toBe(401);
  });

  it("the audit log shows who, why and the end", async () => {
    const cookie = await visit();
    expect((await call(logout, { method: "POST", url: "/api/auth/logout", cookie })).status).toBe(200);
    expect(await read(cookie)).toBe(401);
    await withdrawVisits();
    expect(await entries()).toEqual([
      "Allowed ERP support to visit for 24 hours (view only)",
      "Support visit started by Olive Owner (view only, 30 minutes at most). Reason: Fees page looks wrong",
      "Support visit ended",
      "Withdrew support access",
    ]);
  });
});

describe("the support account", () => {
  it("can't log in, isn't an admin, and an ordinary session for it is worthless", async () => {
    await allowVisits();
    await visit();
    const user = (await User.findOne({ role: "support" }).lean<{ _id: { toString(): string }; email?: string }>())!;
    expect(user.email).toBeUndefined();
    expect(ROLES as readonly string[]).not.toContain("support");
    expect(await User.countDocuments({ role: "admin" })).toBe(1);
    expect((await call(login, { method: "POST", url: "/api/auth/login", body: { email: "ERP Support", password: "!" } })).status).not.toBe(200);
    expect(await read(await cookieFor({ _id: user._id, role: "admin" }))).toBe(401);
  });
});
