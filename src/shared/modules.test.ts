import { existsSync } from "fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setupTestDatabase } from "@/test/db";
import { call, cookieFor, createAdmin } from "@/test/api";
import { enabledItems, PORTALS } from "@/components/shell/nav";
import { parseInstitutionType } from "./institution";
import { isPathEnabled, MODULE_IDS, MODULES, ModuleId, modulesFor, resolveModules } from "./modules";

setupTestDatabase();

/** Loads a file as it would run in a copy with this plan. */
async function withPlan<T>(plan: string, extras: string, load: () => Promise<T>): Promise<T> {
  vi.stubEnv("NEXT_PUBLIC_PLAN", plan);
  vi.stubEnv("NEXT_PUBLIC_EXTRA_MODULES", extras);
  vi.resetModules();
  return load();
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("resolveModules", () => {
  it("switches everything on by default", () => {
    expect([...resolveModules(undefined, undefined)].sort()).toEqual([...MODULE_IDS].sort());
    expect(resolveModules("", "").size).toBe(MODULE_IDS.length);
  });

  it("adds extra modules to a smaller plan", () => {
    expect([...resolveModules("basic", " transport, hostel ")].sort()).toEqual(["hostel", "queries", "tests", "transport"]);
  });

  it("stops on a misspelt plan or module", () => {
    expect(() => resolveModules("gold", undefined)).toThrow(/NEXT_PUBLIC_PLAN/);
    expect(() => resolveModules("basic", "transprt")).toThrow(/transprt/);
    expect(() => resolveModules("toString", undefined)).toThrow();
    expect(() => parseInstitutionType("collage")).toThrow(/NEXT_PUBLIC_INSTITUTION_TYPE/);
    expect(parseInstitutionType(undefined)).toBe("college");
  });
});

describe("module paths", () => {
  it("all point at real pages and APIs", () => {
    const paths = MODULE_IDS.flatMap((id) => [...MODULES[id].paths]);
    expect(paths.filter((path) => !existsSync(`src/app${path}`))).toEqual([]);
  });
});

describe("a module that is switched off", () => {
  // Each module on its own: everything else in the basic plan plus every other module as an extra.
  const cases = MODULE_IDS.filter((id) => !["tests", "queries"].includes(id)).map((id) => ({
    id,
    extras: MODULE_IDS.filter((other) => other !== id).join(","),
  }));

  it.each(cases)("$id: its APIs refuse and its pages are off", async ({ id, extras }) => {
    const { route } = await withPlan("basic", extras, () => import("@/server/http/route"));
    const { BUILD_MODULES, isPathEnabled } = await import("./modules");
    const cookie = await cookieFor(await createAdmin());
    const handler = route({}, async () => ({ ok: true }));

    for (const path of MODULES[id as ModuleId].paths) {
      expect(isPathEnabled(BUILD_MODULES, path), path).toBe(false);
      if (path.startsWith("/api/")) {
        expect((await call(handler, { url: `${path}/anything`, cookie })).status, path).toBe(403);
      }
    }
    expect((await call(handler, { url: "/api/notices", cookie })).status).toBe(200);
  });

  it("drops out of the menu, and Fees goes only when hostel and transport are both off", () => {
    const adminLinks = (plan: string, added: string[]) => {
      const enabled = modulesFor({ plan, added, removed: [] });
      return enabledItems(PORTALS.admin.menu, (href) => isPathEnabled(enabled, href)).map((item) => item.href);
    };
    const basic = adminLinks("basic", []);
    expect(basic).toContain("/admin/tests");
    expect(basic).not.toContain("/admin/forums");
    expect(basic).not.toContain("/admin/fees");
    expect(adminLinks("basic", ["transport"])).toContain("/admin/fees");
  });
});

describe("modulesFor", () => {
  it("is the plan, plus added, minus removed", () => {
    expect([...modulesFor({ plan: "basic", added: ["transport", "forums"], removed: ["queries", "forums"] })].sort()).toEqual(["tests", "transport"]);
  });

  it("never switches on school-only modules in a college", () => {
    const enabled = modulesFor({ plan: "premium", added: ["diary"], removed: [] });
    expect([...enabled].filter((id) => ["diary", "reportCards", "admissions"].includes(id))).toEqual([]);
    expect(enabled.has("hostel")).toBe(true);
  });

  it("ignores names it doesn't know instead of switching things on", () => {
    expect(modulesFor({ plan: "gold", added: ["teleport"], removed: [] }).size).toBe(0);
    expect(modulesFor({ plan: "toString", added: [], removed: [] }).size).toBe(0);
  });
});
