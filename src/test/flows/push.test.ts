import { beforeEach, describe, expect, it, vi } from "vitest";
import webpush from "web-push";
import PushSubscription from "@/models/PushSubscription";
import Session from "@/models/Session";
import { endSession } from "@/server/auth/sessions";
import { notifyUsers } from "@/server/notifications/notify";
import { setupTestDatabase } from "@/test/db";
import { call, cookieFor, createAdmin, createTeacher } from "@/test/api";
import { DELETE as unsubscribe, POST as subscribe } from "@/app/api/push/subscribe/route";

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
