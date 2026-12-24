import { describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_INSTITUTION_TYPE = "school";
});

import User from "@/models/User";
import { DEMO_LOGINS, isDemoAccount } from "@/lib/demoAccounts";
import { setupTestDatabase } from "@/test/db";
import { call, cookieFor, createAdmin, createParent, createStudent } from "@/test/api";
import { POST as changePassword } from "@/app/api/auth/change-password/route";
import { moveClass } from "@/server/yearEnd/service";

setupTestDatabase();

describe("school demo logins", () => {
  it("offers all four roles and protects each one", () => {
    expect(DEMO_LOGINS.map((login) => login.label)).toEqual(["Admin", "Teacher", "Student", "Parent"]);
    expect(DEMO_LOGINS.every((login) => isDemoAccount(login.email))).toBe(true);
    expect(isDemoAccount("26pri00001@school.edu")).toBe(true);
    expect(isDemoAccount("admin@college.edu")).toBe(false);
  });

  it("won't let a visitor change the parent's password", async () => {
    const parent = await createParent([]);
    await User.updateOne({ _id: parent._id }, { email: "leela.menon@school.edu" });
    const body = { currentPassword: "password123", newPassword: "maple7river42" };
    expect((await call(changePassword, { method: "POST", cookie: await cookieFor(parent), body })).status).toBe(403);
  });

  it("won't move the demo student at year end, even to stay back", async () => {
    const admin = await createAdmin();
    const cls = { branch: "PRIMARY", year: 8, section: "Section 1" };
    const { user } = await createStudent({ ...cls, name: "Asha" });
    await User.updateOne({ _id: user._id }, { email: "26pri00001@school.edu" });
    const actor = { userId: admin._id.toString(), role: "admin" } as Parameters<typeof moveClass>[0];
    for (const outcome of ["stay", "MIDDLE"]) {
      await expect(moveClass(actor, cls, [{ userId: user._id.toString(), outcome }])).rejects.toMatchObject({ status: 403 });
    }
    expect((await User.findById(user._id))?.year).toBe(8);
  });
});
