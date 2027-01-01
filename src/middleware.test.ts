import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "./middleware";
import { signToken } from "@/lib/jwt";
import type { Role } from "@/lib/authConfig";

const USER_ID = "64b000000000000000000001";

async function visit(path: string, options: { role?: Role; pwc?: boolean; method?: string; origin?: string } = {}) {
  const headers: Record<string, string> = { host: "localhost" };
  if (options.role) headers.cookie = `token=${await signToken({ userId: USER_ID, role: options.role, sid: "s1", pwc: options.pwc }, 60)}`;
  if (options.origin) headers.origin = options.origin;
  const response = await middleware(new NextRequest(`http://localhost${path}`, { method: options.method ?? "GET", headers }));
  return { status: response.status, location: response.headers.get("location") };
}

describe("middleware", () => {
  it("sends visitors without a login to /login", async () => {
    expect(await visit("/admin")).toEqual({ status: 307, location: "http://localhost/login" });
    expect(await visit("/teachers/attendance")).toMatchObject({ location: "http://localhost/login" });
  });

  it("keeps each role inside its own portal", async () => {
    expect((await visit("/admin/fees", { role: "admin" })).status).toBe(200);
    expect(await visit("/admin/fees", { role: "student" })).toMatchObject({ location: "http://localhost/student" });
    expect(await visit("/student", { role: "teacher" })).toMatchObject({ location: "http://localhost/teachers" });
    expect(await visit("/", { role: "teacher" })).toMatchObject({ location: "http://localhost/teachers" });
    expect((await visit("/accounts/finance", { role: "accountant" })).status).toBe(200);
    expect(await visit("/admin/finance", { role: "accountant" })).toMatchObject({ location: "http://localhost/accounts" });
    expect(await visit("/accounts", { role: "admin" })).toMatchObject({ location: "http://localhost/admin" });
  });

  it("sends users who must change their password to /change-password, and blocks other APIs", async () => {
    expect(await visit("/student", { role: "student", pwc: true })).toMatchObject({ location: "http://localhost/change-password" });
    expect((await visit("/api/notices", { role: "student", pwc: true })).status).toBe(403);
    expect((await visit("/api/auth/me", { role: "student", pwc: true })).status).toBe(200);
  });

  it("answers 401 for APIs without a token, but lets login and forgotten passwords through", async () => {
    expect((await visit("/api/notices")).status).toBe(401);
    for (const path of ["login", "forgot-password", "reset-password"]) {
      expect((await visit(`/api/auth/${path}`, { method: "POST" })).status).toBe(200);
    }
  });

  it("blocks cross-site writes", async () => {
    expect((await visit("/api/notices", { role: "admin", method: "POST", origin: "https://evil.example" })).status).toBe(403);
    expect((await visit("/api/notices", { role: "admin", method: "POST", origin: "http://localhost" })).status).toBe(200);
  });
});
