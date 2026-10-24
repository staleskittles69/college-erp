import { beforeEach, describe, expect, it, vi } from "vitest";
import webpush from "web-push";
import PushSubscription from "@/models/PushSubscription";
import Session from "@/models/Session";
import { endSession } from "@/server/auth/sessions";
import { notifyUsers } from "@/server/notifications/notify";
import { setupTestDatabase } from "@/test/db";
import Notification from "@/models/Notification";
import { call, cookieFor, createAdmin, createStudent, createTeacher } from "@/test/api";
import { DELETE as unsubscribe, POST as subscribe } from "@/app/api/push/subscribe/route";
import { POST as postNotice } from "@/app/api/notices/route";

vi.mock("web-push", () => ({ default: { setVapidDetails: vi.fn(), sendNotification: vi.fn() } }));
vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "test-public");
vi.stubEnv("VAPID_PRIVATE_KEY", "test-private");
vi.stubEnv("VAPID_SUBJECT", "https://example.test");

setupTestDatabase();

const send = vi.mocked(webpush.sendNotification);
const device = (n: number) => ({ endpoint: `https://push.example.test/device-${n}`, keys: { p256dh: `p256dh-${n}`, auth: `auth-${n}` } });

beforeEach(() => {
  send.mockReset();
});

// A teacher who turned on notifications on one device, and an admin to send them something.
async function setup() {
  const { user: teacher } = await createTeacher();
  const teacherCookie = await cookieFor(teacher);
  const admin = await createAdmin();
  const subscribed = await call(subscribe, { method: "POST", cookie: teacherCookie, body: device(1) });
  expect(subscribed.status).toBe(200);
  return { teacher, teacherCookie, admin };
}

function notice(admin: { _id: { toString(): string } }, recipientUserIds: string[]) {
  return notifyUsers({
    recipientUserIds,
    type: "notice_posted",
    actorUserId: admin._id.toString(),
    actorName: "Admin",
    title: "New notice",
    preview: "Exams start Monday",
    link: "/teachers/notices",
  });
}

describe("phone push notifications", () => {
  it("saves the device against the current login", async () => {
    const { teacher } = await setup();
    const saved = await PushSubscription.findOne({ endpoint: device(1).endpoint }).lean<{ userId: unknown; sessionId: string }>();
    const session = await Session.findOne({ userId: teacher._id }).lean<{ _id: string }>();
    expect(String(saved!.userId)).toBe(teacher._id.toString());
    expect(saved!.sessionId).toBe(session!._id);
  });

  it("rejects a subscription that isn't a real https push address", async () => {
    const { teacherCookie } = await setup();
    const bad = await call(subscribe, { method: "POST", cookie: teacherCookie, body: { ...device(2), endpoint: "http://evil.test" } });
    expect(bad.status).toBe(400);
  });

  it("a bell notification is also pushed, with the same text and link", async () => {
    const { teacher, admin } = await setup();
    await notice(admin, [teacher._id.toString(), admin._id.toString()]);

    expect(send).toHaveBeenCalledTimes(1);
    const [target, payload] = send.mock.calls[0];
    expect(target.endpoint).toBe(device(1).endpoint);
    expect(JSON.parse(payload as string)).toEqual({ title: "New notice", body: "Exams start Monday", link: "/teachers/notices" });
  });

  it("stops once the login on that device has ended", async () => {
    const { teacher, admin } = await setup();
    const session = await Session.findOne({ userId: teacher._id }).lean<{ _id: string }>();
    await endSession(session!._id);

    await notice(admin, [teacher._id.toString()]);
    expect(send).not.toHaveBeenCalled();
    expect(await PushSubscription.countDocuments()).toBe(0);
  });

  it("forgets devices the push service says are gone", async () => {
    const { teacher, admin } = await setup();
    send.mockRejectedValueOnce(Object.assign(new Error("Gone"), { statusCode: 410 }));

    await notice(admin, [teacher._id.toString()]);
    expect(await PushSubscription.countDocuments()).toBe(0);
  });

  it("turning it off removes only your own device", async () => {
    const { teacherCookie, admin } = await setup();
    const adminTry = await call(unsubscribe, { method: "DELETE", cookie: await cookieFor(admin), body: { endpoint: device(1).endpoint } });
    expect(adminTry.status).toBe(200);
    expect(await PushSubscription.countDocuments()).toBe(1);

    await call(unsubscribe, { method: "DELETE", cookie: teacherCookie, body: { endpoint: device(1).endpoint } });
    expect(await PushSubscription.countDocuments()).toBe(0);
  });
});

describe("announcements reach students", () => {
  const bellFor = (user: { _id: unknown }) => Notification.find({ recipientUserId: user._id }).lean<{ title: string; link: string }[]>();

  it("a student notice gives the student a bell item and a push, and teachers nothing", async () => {
    const { user: student } = await createStudent({ branch: "CSE", year: 2 });
    const { user: teacher } = await createTeacher();
    await call(subscribe, { method: "POST", cookie: await cookieFor(student), body: device(1) });

    await call(postNotice, { method: "POST", cookie: await cookieFor(await createAdmin()), body: { title: "Exams start Monday", body: "x" } });

    expect(await bellFor(student)).toMatchObject([{ title: "New announcement", link: "/student/announcements" }]);
    expect(await bellFor(teacher)).toHaveLength(0);
    expect(send).toHaveBeenCalledTimes(1);
    expect(JSON.parse(send.mock.calls[0][1] as string)).toEqual({ title: "New announcement", body: "Exams start Monday", link: "/student/announcements" });
  });

  it("follows the notice's branch/year targeting, and staff-room notices skip students", async () => {
    const { user: inClass } = await createStudent({ branch: "CSE", year: 2 });
    const { user: otherYear } = await createStudent({ branch: "CSE", year: 3 });
    const { user: otherBranch } = await createStudent({ branch: "ECE", year: 2 });
    const admin = await cookieFor(await createAdmin());

    await call(postNotice, { method: "POST", cookie: admin, body: { title: "CSE 2nd years", body: "x", targetBranch: "CSE", targetYear: 2 } });
    await call(postNotice, { method: "POST", cookie: admin, body: { title: "Staff room", body: "x", audience: "teachers" } });

    expect(await bellFor(inClass)).toHaveLength(1);
    expect(await bellFor(otherYear)).toHaveLength(0);
    expect(await bellFor(otherBranch)).toHaveLength(0);
  });

  it("a notice for both reaches students and teachers, each with their own link", async () => {
    const { user: student } = await createStudent();
    const { user: teacher } = await createTeacher();

    await call(postNotice, { method: "POST", cookie: await cookieFor(await createAdmin()), body: { title: "Holiday", body: "x", audience: "both" } });

    expect(await bellFor(student)).toMatchObject([{ link: "/student/announcements" }]);
    expect(await bellFor(teacher)).toMatchObject([{ link: "/teachers/notices" }]);
  });
});
