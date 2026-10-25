import { describe, expect, it } from "vitest";
import Session from "@/models/Session";
import User from "@/models/User";
import { setupTestDatabase } from "@/test/db";
import { call, cookieFor, createAdmin, createStudent } from "@/test/api";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as changePassword } from "@/app/api/auth/change-password/route";
import { GET as me } from "@/app/api/auth/me/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { GET as notices } from "@/app/api/notices/route";

setupTestDatabase();

describe("login", () => {
  it("accepts a roll number for students and sets a session cookie", async () => {
    await createStudent({ rollNo: "25CSE00042" });
    const result = await call(login, { method: "POST", body: { email: "25cse00042", password: "password123" } });
    expect(result.status).toBe(200);
    expect(result.json.user.role).toBe("student");
    expect(result.response.headers.get("set-cookie")).toMatch(/^token=/);
    expect(await Session.countDocuments()).toBe(1);
  });

  it("gives the same answer for a wrong password and an unknown account, then rate-limits", async () => {
    await createAdmin({ email: "office@college.edu" });
    const wrong = await call(login, { method: "POST", body: { email: "office@college.edu", password: "nope" } });
    const unknown = await call(login, { method: "POST", body: { email: "ghost@college.edu", password: "nope" } });
    expect([wrong.status, unknown.status]).toEqual([401, 401]);
    expect(wrong.json).toEqual(unknown.json);

    // From one address, the ip+account limit (5) trips first.
    const fromAttacker = { "x-forwarded-for": "1.2.3.4" };
    let last = wrong;
    for (let i = 0; i < 6; i++) {
      last = await call(login, { method: "POST", body: { email: "office@college.edu", password: "nope" }, headers: fromAttacker });
    }
    expect(last.status).toBe(429);
    expect(last.response.headers.get("retry-after")).toMatch(/^\d+$/);
  });

  it("can't be dodged by faking an address in front of the one the proxy added", async () => {
    await createAdmin({ email: "office@college.edu" });
    let last;
    for (let i = 0; i < 6; i++) {
      const headers = { "x-forwarded-for": `10.0.0.${i}, 1.2.3.4` };
      last = await call(login, { method: "POST", body: { email: "office@college.edu", password: "nope" }, headers });
    }
    expect(last?.status).toBe(429);
  });

  it("doesn't lock everyone out when the proxy sends no address", async () => {
    await createStudent({ rollNo: "25CSE00042" });
    // 25 typos across different accounts would trip a shared per-address counter (limit 20).
    for (let i = 0; i < 25; i++) {
      await call(login, { method: "POST", body: { email: `ghost${i}@college.edu`, password: "nope" } });
    }
    const result = await call(login, { method: "POST", body: { email: "25cse00042", password: "password123" } });
    expect(result.status).toBe(200);
  });

  it("answers 400 for a missing field and for malformed JSON", async () => {
    expect((await call(login, { method: "POST", body: { email: "x" } })).json.error).toBe("Roll number/email and password are required");
    expect((await call(login, { method: "POST", rawBody: "{" })).status).toBe(400);
  });
});

describe("forced password change", () => {
  it("blocks everything but change-password/me/logout until the password is changed", async () => {
    const admin = await createAdmin({ mustChangePassword: true });
    const cookie = await cookieFor(admin);
    expect((await call(notices, { cookie })).status).toBe(401);
    expect((await call(me, { cookie })).json.mustChangePassword).toBe(true);

    const weak = await call(changePassword, { method: "POST", cookie, body: { currentPassword: "password123", newPassword: "short" } });
    expect(weak.status).toBe(400);

    const changed = await call(changePassword, { method: "POST", cookie, body: { currentPassword: "password123", newPassword: "A-much-Better-pass-42" } });
    expect(changed.status).toBe(200);
    expect((await User.findById(admin._id).lean<{ mustChangePassword: boolean }>())?.mustChangePassword).toBe(false);

    // The old session is gone; the response carries a fresh cookie for this device.
    expect((await call(me, { cookie })).status).toBe(401);
    const fresh = changed.response.headers.get("set-cookie")!.split(";")[0];
    expect((await call(notices, { cookie: fresh })).status).toBe(200);
  });
});

describe("logout", () => {
  it("ends the session so a copied cookie stops working", async () => {
    const cookie = await cookieFor(await createAdmin());
    expect((await call(me, { cookie })).status).toBe(200);
    expect((await call(logout, { method: "POST", cookie })).status).toBe(200);
    expect((await call(me, { cookie })).status).toBe(401);
  });
});
