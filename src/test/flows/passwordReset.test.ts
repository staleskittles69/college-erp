import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setupTestDatabase } from "@/test/db";
import { call, cookieFor, createAdmin, createParent, createStudent, createTeacher } from "@/test/api";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as forgot } from "@/app/api/auth/forgot-password/route";
import { POST as reset } from "@/app/api/auth/reset-password/route";
import { GET as requests } from "@/app/api/admin/password-requests/route";
import { DELETE as dismiss, POST as resetByAdmin } from "@/app/api/admin/password-requests/[id]/route";
import { DEMO_LOGINS } from "@/lib/demoAccounts";
import LoginAttempt from "@/models/LoginAttempt";
import Notification from "@/models/Notification";
import PasswordReset from "@/models/PasswordReset";
import Session from "@/models/Session";
import User from "@/models/User";

setupTestDatabase();

const NEW_PASSWORD = "Quiet-river-stone-58";
let sent: { to: string[]; text: string }[];
let resendWorks: boolean;

beforeEach(() => {
  sent = [];
  resendWorks = true;
  vi.stubEnv("RESEND_API_KEY", "key");
  vi.stubEnv("EMAIL_FROM", "School <no-reply@hill.in>");
  vi.stubEnv("APP_URL", "https://erp.hill.in/");
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: { body: string }) => {
    sent.push(JSON.parse(init.body));
    return new Response("{}", { status: resendWorks ? 200 : 500 });
  }));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const ask = (identifier: string, headers?: Record<string, string>) => call(forgot, { method: "POST", body: { identifier }, headers });
const use = (token: string, newPassword = NEW_PASSWORD) => call(reset, { method: "POST", body: { token, newPassword } });
const logIn = (email: string, password: string) => call(login, { method: "POST", body: { email, password } });
const tokenIn = (text: string) => text.match(/#(\S+)/)![1];
const listed = async () => (await call(requests, { cookie: await cookieFor(await createAdmin()) })).json;

async function link(email: string) {
  await ask(email);
  return tokenIn(sent.at(-1)!.text);
}

describe("emailed link", () => {
  it("sets a new password, once, and ends old sessions", async () => {
    const { user } = await createTeacher();
    await cookieFor(user);
    const token = await link(user.email);
    expect(sent[0].to).toEqual([user.email]);
    expect(sent[0].text).toContain(`https://erp.hill.in/reset-password#${token}`);
    expect(JSON.stringify(await PasswordReset.find().lean())).not.toContain(token);

    expect((await use(token)).status).toBe(200);
    expect(await Session.countDocuments({ userId: user._id })).toBe(0);
    expect((await logIn(user.email, "password123")).status).toBe(401);
    expect((await logIn(user.email, NEW_PASSWORD)).status).toBe(200);
    expect((await use(token, "Another-river-stone-58")).status).toBe(400);
  });

  it("works for parents, and uses APP_URL rather than the request's host", async () => {
    const { user: child } = await createStudent();
    const parent = await createParent([child._id]);
    await ask(parent.email, { host: "evil.example", "x-forwarded-host": "evil.example" });
    expect(sent[0].text).not.toContain("evil");
    expect((await use(tokenIn(sent[0].text))).status).toBe(200);
  });

  it("refuses wrong, expired and replaced links", async () => {
    const { user } = await createTeacher();
    expect((await use("made-up")).status).toBe(400);
    const first = await link(user.email);
    const second = await link(user.email);
    expect((await use(first)).status).toBe(400);
    await PasswordReset.updateMany({}, { expiresAt: new Date(Date.now() - 1000) });
    expect((await use(second)).status).toBe(400);
  });

  it("dies when the email or password changes, or the account closes", async () => {
    for (const change of [{ email: "moved@hill.in" }, { password: "another-hash" }, { role: "former" }]) {
      const { user } = await createTeacher();
      const token = await link(user.email);
      await User.updateOne({ _id: user._id }, change);
      expect((await use(token)).status).toBe(400);
    }
  });

  it("survives a weak password, so the person can try again", async () => {
    const { user } = await createTeacher();
    const token = await link(user.email);
    expect((await use(token, "short")).status).toBe(400);
    expect((await use(token)).status).toBe(200);
  });
});

describe("asking", () => {
  it("answers the same whether or not the account exists, and never emails closed or demo accounts", async () => {
    const { user } = await createTeacher();
    const former = await createAdmin({ role: "former" });
    const demo = await createAdmin({ email: DEMO_LOGINS[0].email });
    const replies = [];
    for (const who of [user.email, "nobody@hill.in", former.email, demo.email]) replies.push(await ask(who));
    expect(new Set(replies.map(({ status, json }) => JSON.stringify({ status, json }))).size).toBe(1);
    expect(replies[0].status).toBe(200);
    expect(sent.map((email) => email.to[0])).toEqual([user.email]);
    expect(await listed()).toEqual([]);
  });

  it("stops emailing after three requests, without touching the login limits", async () => {
    const { user } = await createTeacher();
    for (let i = 0; i < 5; i++) expect((await ask(user.email)).status).toBe(200);
    expect(sent).toHaveLength(3);
    const counters = await LoginAttempt.find().lean();
    expect(counters.filter((counter) => !counter.key.startsWith("w:"))).toEqual([]);
    expect((await logIn(user.email, "password123")).status).toBe(200);
  });

  it("limits how often one address can ask", async () => {
    const headers = { "x-forwarded-for": "203.0.113.9" };
    for (let i = 0; i < 30; i++) expect((await ask(`nobody${i}@hill.in`, headers)).status).toBe(200);
    expect((await ask("nobody@hill.in", headers)).status).toBe(429);
  });

  it("puts students on the admin's list, once, with one alert", async () => {
    const admin = await createAdmin();
    const { user, student } = await createStudent({ name: "Asha" });
    await ask(student.rollNo);
    await ask(student.rollNo);
    expect(sent).toEqual([]);
    expect(await listed()).toMatchObject([{ userId: user._id.toString(), name: "Asha", role: "student" }]);
    expect(await Notification.countDocuments({ recipientUserId: admin._id, type: "password_request" })).toBe(1);
  });

  it("falls back to the list when email isn't set up or fails", async () => {
    const [{ user: one }, { user: two }] = [await createTeacher(), await createTeacher()];
    resendWorks = false;
    await ask(one.email);
    vi.stubEnv("RESEND_API_KEY", "");
    await ask(two.email);
    expect((await listed()).map((row: { login: string }) => row.login)).toEqual([one.email, two.email]);
  });
});

describe("the admin's list", () => {
  it("gives a one-time password that must be changed, and clears the request", async () => {
    const cookie = await cookieFor(await createAdmin());
    const { user, student } = await createStudent();
    await cookieFor(user);
    await ask(student.rollNo);
    const params = { id: user._id.toString() };
    const { status, json } = await call(resetByAdmin, { method: "POST", params, cookie });
    expect(status).toBe(200);
    expect(await Session.countDocuments({ userId: user._id })).toBe(0);
    expect((await logIn(user.email, json.plainPassword)).status).toBe(200);
    expect((await User.findById(user._id))!.mustChangePassword).toBe(true);
    expect(await listed()).toEqual([]);

    await ask(student.rollNo);
    expect((await call(dismiss, { method: "DELETE", params, cookie })).status).toBe(200);
    expect(await listed()).toEqual([]);
  });

  it("refuses demo accounts, closed accounts, yourself and non-admins", async () => {
    const admin = await createAdmin();
    const demo = await createAdmin({ email: DEMO_LOGINS[0].email });
    const former = await createAdmin({ role: "former" });
    const { user: teacher } = await createTeacher();
    const attempt = async (by: typeof admin, id: unknown) =>
      (await call(resetByAdmin, { method: "POST", params: { id: String(id) }, cookie: await cookieFor(by) })).status;
    expect(await attempt(admin, demo._id)).toBe(403);
    expect(await attempt(admin, former._id)).toBe(404);
    expect(await attempt(admin, admin._id)).toBe(400);
    expect(await attempt(teacher, admin._id)).toBe(403);
  });
});
