import { existsSync } from "fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { setupTestDatabase } from "@/test/db";
import { call, cookieFor, createAdmin } from "@/test/api";
import { signToken } from "@/lib/jwt";
import { parseInstitutionType } from "./institution";
import { MODULE_IDS, MODULES, ModuleId, resolveModules } from "./modules";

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

  it.each(cases)("$id: its APIs refuse and its pages go to the dashboard", async ({ id, extras }) => {
    const { middleware } = await withPlan("basic", extras, () => import("@/middleware"));
    const { route } = await import("@/server/http/route");
    const admin = await createAdmin();
    const cookie = await cookieFor(admin);
    const handler = route({}, async () => ({ ok: true }));

    for (const path of MODULES[id as ModuleId].paths) {
      if (path.startsWith("/api/")) {
        expect((await call(handler, { url: `${path}/anything`, cookie })).status, path).toBe(403);
        const response = await middleware(new NextRequest(`http://localhost${path}`, { headers: { cookie } }));
        expect(response.status, path).toBe(403);
      } else {
        const role = path.startsWith("/admin") ? "admin" : path.startsWith("/teachers") ? "teacher" : path.startsWith("/parents") ? "parent" : "student";
        const token = await signToken({ userId: String(admin._id), role, sid: "s1" }, 60);
        const response = await middleware(new NextRequest(`http://localhost${path}`, { headers: { cookie: `token=${token}` } }));
        const home = { admin: "/admin", teacher: "/teachers", student: "/student", parent: "/parents" }[role];
        expect(response.headers.get("location"), path).toBe(`http://localhost${home}`);
      }
    }
    expect((await call(handler, { url: "/api/notices", cookie })).status).toBe(200);
  });

  it("drops out of the menu, and Fees goes only when hostel and transport are both off", async () => {
    const basic = await withPlan("basic", "", () => import("@/components/shell/nav"));
    const links = basic.PORTALS.admin.menu.map((item) => item.href);
    expect(links).toContain("/admin/tests");
    expect(links).not.toContain("/admin/forums");
    expect(links).not.toContain("/admin/fees");

    const withBus = await withPlan("basic", "transport", () => import("@/components/shell/nav"));
    expect(withBus.PORTALS.admin.menu.map((item) => item.href)).toContain("/admin/fees");
  });
});
