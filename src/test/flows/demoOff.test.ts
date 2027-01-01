import { describe, expect, it, vi } from "vitest";

// A real school's copy: the demo switch is not set.
vi.hoisted(() => {
  delete process.env.NEXT_PUBLIC_DEMO;
});

import { DEMO_LOGINS, isDemoAccount } from "@/lib/demoAccounts";
import { setupTestDatabase } from "@/test/db";
import { call, cookieFor, createAdmin } from "@/test/api";
import { POST as changePassword } from "@/app/api/auth/change-password/route";

setupTestDatabase();

describe("without the demo switch", () => {
  it("offers no demo logins and treats no account as one", () => {
    expect(DEMO_LOGINS).toEqual([]);
    expect(isDemoAccount("admin@college.edu")).toBe(false);
    expect(isDemoAccount("admin@school.edu")).toBe(false);
  });

  it("lets an account with a demo address change its password", async () => {
    const cookie = await cookieFor(await createAdmin({ email: "admin@college.edu" }));
    const body = { currentPassword: "password123", newPassword: "A-much-Better-pass-42" };
    expect((await call(changePassword, { method: "POST", cookie, body })).status).toBe(200);
  });
});
