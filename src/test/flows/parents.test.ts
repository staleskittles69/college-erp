import { readdirSync, readFileSync } from "fs";
import path from "path";
import { beforeEach, describe, expect, it } from "vitest";
import Marks from "@/models/Marks";
import Notification from "@/models/Notification";
import Parent from "@/models/Parent";
import Session from "@/models/Session";
import User from "@/models/User";
import { DELETE as unlinkRoute, GET as listRoute, POST as addRoute } from "@/app/api/admin/parents/route";
import { POST as resetRoute } from "@/app/api/admin/parents/reset-password/route";
import { POST as markRoute } from "@/app/api/attendance/route";
import { POST as postNotice } from "@/app/api/notices/route";
import { GET as bellRoute } from "@/app/api/notifications/route";
import { GET as childrenRoute } from "@/app/api/parents/me/children/route";
import { GET as attendanceRoute } from "@/app/api/parents/me/attendance/route";
import { GET as feesRoute } from "@/app/api/parents/me/fees/route";
import { GET as financeRoute } from "@/app/api/parents/me/finance/route";
import { GET as marksRoute } from "@/app/api/parents/me/marks/route";
import { GET as noticesRoute } from "@/app/api/parents/me/notices/route";
import { GET as timetableRoute } from "@/app/api/parents/me/timetable/route";
import { DELETE as deleteStudentRoute } from "@/app/api/students/[id]/route";
import { call, cookieFor, createAdmin, createParent, createStudent } from "../api";
import { setupTestDatabase } from "../db";

setupTestDatabase();

const CHILD_ROUTES = { attendance: attendanceRoute, fees: feesRoute, finance: financeRoute, marks: marksRoute, notices: noticesRoute, timetable: timetableRoute };

let admin: string;
let child: string;
let stranger: string;

beforeEach(async () => {
  admin = await cookieFor(await createAdmin());
  child = String((await createStudent({ name: "Asha" })).user._id);
  stranger = String((await createStudent({ name: "Other Child" })).user._id);
});

describe("what a parent can see", () => {
  it.each(Object.entries(CHILD_ROUTES))("%s: own child only", async (name, handler) => {
    const cookie = await cookieFor(await createParent([child]));
    const url = (id: string) => `/api/parents/me/${name}?child=${id}`;
    expect((await call(handler, { url: url(child), cookie })).status).toBe(200);
    expect((await call(handler, { url: url(stranger), cookie })).status).toBe(404);
    expect((await call(handler, { url: url(child), cookie: admin })).status).toBe(403);
  });

  it("lists linked children and shows the right child's marks", async () => {
    await Marks.create({ studentId: child, subject: "Maths", examType: "Quiz", obtained: 8, max: 10 });
    await Marks.create({ studentId: stranger, subject: "Maths", examType: "Quiz", obtained: 3, max: 10 });
    const cookie = await cookieFor(await createParent([child]));
    const children = await call(childrenRoute, { url: "/api/parents/me/children", cookie });
    expect(children.json.map((entry: { name: string }) => entry.name)).toEqual(["Asha"]);
    const marks = await call(marksRoute, { url: `/api/parents/me/marks?child=${child}`, cookie });
    expect(marks.json.map((mark: { obtained: number }) => mark.obtained)).toEqual([8]);
  });
});

describe("routes that don't name parents", () => {
  const OPEN = ["auth/change-password", "auth/logout", "auth/me", "auth/sessions/revoke-all", "notifications", "notifications/[id]", "notifications/read-all", "push/subscribe"];
  const root = path.join(process.cwd(), "src/app/api");
  const files = (readdirSync(root, { recursive: true }) as string[])
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => file.endsWith("route.ts") && /[^c]route\(/.test(readFileSync(path.join(root, file), "utf8")))
    .map((file) => file.replace(/\/route\.ts$/, ""));

  it("refuses a parent everywhere else, whatever the method", async () => {
    expect(files.length).toBeGreaterThan(40);
    const cookie = await cookieFor(await createParent([child]));
    const letIn: string[] = [];
    for (const file of files) {
      if (file.startsWith("parents/me/") || OPEN.includes(file)) continue;
      const handlers = await import(/* @vite-ignore */ path.join(root, file, "route.ts").replaceAll("\\", "/"));
      for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE"]) {
        if (!handlers[method]) continue;
        const body = method === "GET" ? undefined : {};
        const { status } = await call(handlers[method], { method, url: `/api/${file}`, cookie, body, params: { id: child } });
        if (status !== 403) letIn.push(`${method} ${file} ${status}`);
      }
    }
    expect(letIn).toEqual([]);
  });

  it("still shows a parent their own notifications", async () => {
    const cookie = await cookieFor(await createParent([child]));
    expect((await call(bellRoute, { url: "/api/notifications", cookie })).status).toBe(200);
  });
});

describe("managing parent logins", () => {
  const add = (body: object) => call(addRoute, { method: "POST", cookie: admin, body });

  it("creates a login that must change its password", async () => {
    const added = await add({ studentId: child, name: "Ravi", email: "Ravi@Example.com" });
    expect(added.status).toBe(200);
    expect(added.json.plainPassword).toBeTruthy();
    expect(await User.findOne({ email: "ravi@example.com" })).toMatchObject({ role: "parent", mustChangePassword: true });
    const listed = await call(listRoute, { url: `/api/admin/parents?studentId=${child}`, cookie: admin });
    expect(listed.json).toHaveLength(1);
  });

  it("asks before linking an email that another family already uses", async () => {
    await add({ studentId: child, name: "Ravi", email: "ravi@example.com" });
    const again = { studentId: stranger, name: "Ravi", email: "ravi@example.com" };
    expect((await add(again)).status).toBe(409);
    expect((await Parent.findOne())?.children).toHaveLength(1);
    expect((await add({ ...again, linkExisting: true })).json).toMatchObject({ linked: true });
    expect((await Parent.findOne())?.children).toHaveLength(2);
  });

  it("refuses an email used by staff or students", async () => {
    const email = (await User.findById(stranger))?.email;
    expect((await add({ studentId: child, name: "Ravi", email, linkExisting: true })).status).toBe(400);
  });

  it("signs the parent out on a password reset", async () => {
    const parent = await createParent([child]);
    const cookie = await cookieFor(parent);
    const reset = await call(resetRoute, { method: "POST", cookie: admin, body: { studentId: child, parentId: String(parent._id) } });
    expect(reset.json.plainPassword).toBeTruthy();
    expect((await call(childrenRoute, { url: "/api/parents/me/children", cookie })).status).toBe(401);
  });

  it("removes access on unlink, and the login once no child is left", async () => {
    const parent = await createParent([child, stranger]);
    const cookie = await cookieFor(parent);
    const unlink = (studentId: string) => call(unlinkRoute, { method: "DELETE", cookie: admin, body: { studentId, parentId: String(parent._id) } });
    expect((await unlink(child)).json.loginRemoved).toBe(false);
    expect((await call(attendanceRoute, { url: `/api/parents/me/attendance?child=${child}`, cookie })).status).toBe(404);
    expect((await unlink(stranger)).json.loginRemoved).toBe(true);
    expect(await User.findById(parent._id)).toBeNull();
    expect(await Session.countDocuments({ userId: parent._id })).toBe(0);
  });

  it("clears the link when the student is deleted", async () => {
    const parent = await createParent([child]);
    expect((await call(deleteStudentRoute, { method: "DELETE", cookie: admin, params: { id: child } })).status).toBe(200);
    expect(await Parent.countDocuments()).toBe(0);
    expect(await User.findById(parent._id)).toBeNull();
  });
});

describe("alerts to parents", () => {
  it("sends one absence alert, even if the register is saved twice", async () => {
    const parent = await createParent([child]);
    const other = await createParent([stranger], "Other Parent");
    const body = {
      bulk: [{ studentId: child, status: "absent" }, { studentId: stranger, status: "present" }],
      subject: "Maths",
      date: "2026-12-21",
      period: 1,
    };
    const first = await call(markRoute, { method: "POST", cookie: admin, body });
    expect(first.status).toBeLessThan(300);
    await call(markRoute, { method: "POST", cookie: admin, body });
    const alerts = await Notification.find({ recipientUserId: parent._id });
    expect(alerts.map((alert) => alert.link)).toEqual([`/parents/attendance?child=${child}`]);
    expect(await Notification.countDocuments({ recipientUserId: other._id })).toBe(0);
  });

  it("sends student announcements to parents, but not teacher-only ones", async () => {
    const parent = await createParent([child]);
    const post = (audience: string) =>
      call(postNotice, { method: "POST", cookie: admin, body: { title: `For ${audience}`, body: "Hello", audience } });
    expect((await post("students")).status).toBeLessThan(300);
    expect((await post("teachers")).status).toBeLessThan(300);
    const alerts = await Notification.find({ recipientUserId: parent._id });
    expect(alerts.map((alert) => alert.messagePreview)).toEqual(["For students"]);
  });
});
