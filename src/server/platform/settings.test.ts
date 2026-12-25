import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setupTestDatabase } from "@/test/db";
import { call, cookieFor, createAdmin } from "@/test/api";
import PlatformConfig from "@/models/PlatformConfig";
import { route } from "@/server/http/route";
import { MODULE_IDS, MODULES } from "@/shared/modules";
import { forgetSettings, getSettings, moduleEnabled, SETTINGS_CACHE_MS } from "./settings";

vi.mock("@/lib/reportError", () => ({ reportError: vi.fn() }));

setupTestDatabase();

function connect() {
  vi.stubEnv("PLATFORM_INSTITUTION_ID", "inst-1");
  vi.stubEnv("PLATFORM_PUBLIC_KEY", "key");
}

const save = (fields: Record<string, unknown>) =>
  PlatformConfig.findByIdAndUpdate("current", { version: 1, plan: "premium", added: [], removed: [], ...fields }, { upsert: true });

beforeEach(forgetSettings);
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("live settings", () => {
  it("are ignored by a copy that isn't connected to the control panel", async () => {
    await save({ plan: "basic" });
    const read = vi.spyOn(PlatformConfig, "findById");
    expect(await moduleEnabled("forums")).toBe(true);
    expect(read).not.toHaveBeenCalled();
  });

  it("fall back to the build settings until the panel has sent something", async () => {
    connect();
    expect(await getSettings()).toMatchObject({ version: 0, status: "active" });
    expect(await moduleEnabled("forums")).toBe(true);
  });

  // School-only modules can't be on in the college copy the tests run as.
  it.each(MODULE_IDS.filter((id) => !("schoolOnly" in MODULES[id])))("switch %s off and on again without a restart", async (id) => {
    connect();
    vi.useFakeTimers({ toFake: ["Date"] });
    const cookie = await cookieFor(await createAdmin());
    const handler = route({}, async () => ({ ok: true }));
    const url = MODULES[id].paths.find((path) => path.startsWith("/api/") && !path.startsWith("/api/teachers/marks"))!;
    const status = async () => (await call(handler, { url, cookie })).status;

    expect(await status()).toBe(200);
    await save({ removed: [id] });
    vi.setSystemTime(Date.now() + SETTINGS_CACHE_MS);
    expect(await status()).toBe(403);
    await save({ version: 2, removed: [] });
    vi.setSystemTime(Date.now() + SETTINGS_CACHE_MS);
    expect(await status()).toBe(200);
  });

  it("keep the last known values when the database can't be read", async () => {
    connect();
    vi.useFakeTimers({ toFake: ["Date"] });
    await save({ plan: "basic" });
    expect(await moduleEnabled("forums")).toBe(false);
    vi.setSystemTime(Date.now() + SETTINGS_CACHE_MS);
    vi.spyOn(PlatformConfig, "findById").mockImplementation(() => { throw new Error("down"); });
    expect(await moduleEnabled("forums")).toBe(false);
  });

  it("fail rather than guess when nothing is known yet", async () => {
    connect();
    vi.spyOn(PlatformConfig, "findById").mockImplementation(() => { throw new Error("down"); });
    await expect(getSettings()).rejects.toThrow("down");
  });
});
