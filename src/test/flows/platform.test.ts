import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { setupTestDatabase } from "@/test/db";
import { call, createAdmin, createStudent } from "@/test/api";
import { connectPlatform, makeKey, signInstruction, TestKey } from "@/test/platform";
import { GET as status } from "@/app/api/platform/status/route";
import { PUT as config } from "@/app/api/platform/config/route";
import { middleware } from "@/middleware";
import AuditLog from "@/models/AuditLog";
import { forgetSettings, getSettings } from "@/server/platform/settings";

setupTestDatabase();

let key: TestKey;
let otherKey: TestKey;
beforeAll(async () => {
  [key, otherKey] = await Promise.all([makeKey(), makeKey()]);
});
beforeEach(() => {
  forgetSettings();
  connectPlatform(key);
});
afterEach(() => vi.unstubAllEnvs());

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
const getStatus = (token: string) => call(status, { url: "/api/platform/status", headers: bearer(token) });
const settings = (overrides = {}) => ({ version: 1, plan: "premium", added: [], removed: [], status: "active", message: "", ...overrides });

async function send(body: unknown, options: Partial<Parameters<typeof signInstruction>[1]> & { key?: TestKey } = {}) {
  const rawBody = JSON.stringify(body);
  const token = await signInstruction(options.key ?? key, { act: "config", body: rawBody, ...options });
  return call(config, { method: "PUT", url: "/api/platform/config", rawBody, headers: bearer(token) });
}

describe("instructions from the control panel", () => {
  it("are accepted when properly signed", async () => {
    expect((await getStatus(await signInstruction(key, { act: "status" }))).status).toBe(200);
  });

  it("are refused without a signature, or with rubbish", async () => {
    expect((await call(status, { url: "/api/platform/status" })).status).toBe(401);
    expect((await getStatus("rubbish")).status).toBe(401);
  });

  it.each([
    ["signed with another key", async () => signInstruction(otherKey, { act: "status" })],
    ["for another institution", async () => signInstruction(key, { act: "status", aud: "inst-2" })],
    ["for another action", async () => signInstruction(key, { act: "config" })],
    ["with a different body", async () => signInstruction(key, { act: "status", body: "x" })],
    ["that has expired", async () => signInstruction(key, { act: "status", issuedAt: Math.floor(Date.now() / 1000) - 120 })],
    ["dated in the future", async () => signInstruction(key, { act: "status", issuedAt: Math.floor(Date.now() / 1000) + 120 })],
    ["of another token type", async () => signInstruction(key, { act: "status", typ: "JWT" })],
  ])("are refused when %s", async (_name, token) => {
    expect((await getStatus(await token())).status).toBe(401);
  });

  it("work only once", async () => {
    const token = await signInstruction(key, { act: "status" });
    const results = await Promise.all([getStatus(token), getStatus(token)]);
    expect(results.map((result) => result.status).sort()).toEqual([200, 401]);
    expect((await getStatus(token)).status).toBe(401);
  });

  it("can be signed with the next key while keys are being replaced", async () => {
    vi.stubEnv("PLATFORM_NEXT_PUBLIC_KEY", otherKey.x);
    expect((await getStatus(await signInstruction(otherKey, { act: "status" }))).status).toBe(200);
    expect((await getStatus(await signInstruction(key, { act: "status" }))).status).toBe(200);
  });

  it("don't exist in a copy that isn't connected", async () => {
    vi.stubEnv("PLATFORM_PUBLIC_KEY", "");
    expect((await getStatus(await signInstruction(key, { act: "status" }))).status).toBe(404);
  });

  it("get past the login check in middleware, and nothing else does", async () => {
    const visit = (path: string) => middleware(new NextRequest(`http://localhost${path}`));
    expect((await visit("/api/platform/status")).status).toBe(200);
    expect((await visit("/api/platformx")).status).toBe(401);
  });
});

describe("the status report", () => {
  it("has totals and the module list, but nothing personal", async () => {
    await createAdmin({ name: "Private Admin", email: "private.admin@college.edu" });
    await createStudent({ name: "Private Student" });
    const { json } = await getStatus(await signInstruction(key, { act: "status" }));
    expect(json.totals).toEqual({ students: 1, teachers: 0, parents: 0, admins: 1, activeUsers: 0 });
    expect(json).toMatchObject({ apiVersion: 1, institutionType: "college", settings: { version: 0, plan: null, status: "active" } });
    expect(JSON.stringify(json)).not.toMatch(/private|@/i);
  });
});

describe("sending settings", () => {
  it("saves them, applies them and tells the institution", async () => {
    const { status: code, json } = await send(settings({ removed: ["transport"], status: "viewOnly", message: "Back soon" }));
    expect(code).toBe(200);
    expect(json.settings).toMatchObject({ version: 1, status: "viewOnly" });
    const live = await getSettings();
    expect(live.modules.has("transport")).toBe(false);
    expect(live.message).toBe("Back soon");
    const [log] = await AuditLog.find().lean();
    expect(log).toMatchObject({ actorName: "Control panel", actorRole: "platform" });
    expect(log.description).toContain("Switched off: ");
    expect(log.description).toContain("from Active to View only");
  });

  it("refuses older versions and accepts an exact repeat once", async () => {
    await send(settings({ version: 5, plan: "basic" }));
    expect((await send(settings({ version: 4 }))).status).toBe(409);
    expect((await send(settings({ version: 5, plan: "standard" }))).status).toBe(409);
    expect((await send(settings({ version: 5, plan: "basic" }))).status).toBe(200);
    expect((await getSettings()).modules.has("forums")).toBe(false);
    expect(await AuditLog.countDocuments()).toBe(1);
  });

  it.each([
    ["an unknown plan", { plan: "gold" }],
    ["an unknown module", { added: ["teleport"] }],
    ["a module both added and removed", { added: ["forums"], removed: ["forums"] }],
    ["an unknown status", { status: "deleted" }],
    ["an unknown field", { extra: true }],
  ])("refuses %s", async (_name, overrides) => {
    expect((await send(settings(overrides))).status).toBe(400);
    expect((await getSettings()).version).toBe(0);
  });

  it("refuses a forged change", async () => {
    expect((await send(settings({ status: "suspended" }), { key: otherKey })).status).toBe(401);
    expect((await getSettings()).status).toBe("active");
  });
});
