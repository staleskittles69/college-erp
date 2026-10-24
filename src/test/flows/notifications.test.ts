import { describe, expect, it } from "vitest";
import Notification from "@/models/Notification";
import { setupTestDatabase } from "@/test/db";
import { call, cookieFor, createAdmin, createStudent } from "@/test/api";
import { GET as list } from "@/app/api/notifications/route";

setupTestDatabase();

// `count` gate-pass notifications for `student`, one minute apart; number 1 is the oldest.
async function seed(student: { _id: unknown }, admin: { _id: unknown }, count: number) {
  const start = Date.now() - count * 60_000;
  await Notification.insertMany(
    Array.from({ length: count }, (_, i) => ({
      recipientUserId: student._id,
      type: "gate_pass_decision",
      actorUserId: admin._id,
      actorName: "Admin",
      title: `Notification ${i + 1}`,
      messagePreview: "Your gate pass is approved",
      link: "/student/gate-pass",
      read: i < 2,
      createdAt: new Date(start + i * 60_000),
    }))
  );
}

describe("notifications list", () => {
  it("defaults to the latest 30, newest first, with the unread total", async () => {
    const { user } = await createStudent();
    const admin = await createAdmin();
    await seed(user, admin, 35);

    const res = await call(list, { cookie: await cookieFor(user), url: "/api/notifications" });
    expect(res.status).toBe(200);
    expect(res.json.notifications).toHaveLength(30);
    expect(res.json.notifications[0].title).toBe("Notification 35");
    expect(res.json.unreadCount).toBe(33);
    expect(res.json.hasMore).toBe(true);
  });

  it("the bell asks for just the latest one", async () => {
    const { user } = await createStudent();
    const admin = await createAdmin();
    await seed(user, admin, 3);

    const res = await call(list, { cookie: await cookieFor(user), url: "/api/notifications?limit=1" });
    expect(res.json.notifications.map((n: { title: string }) => n.title)).toEqual(["Notification 3"]);
    expect(res.json.unreadCount).toBe(1);
    expect(res.json.hasMore).toBe(true);
  });

  it("'Load more' returns only older ones, and says when there are no more", async () => {
    const { user } = await createStudent();
    const admin = await createAdmin();
    await seed(user, admin, 5);
    const cookie = await cookieFor(user);

    const first = await call(list, { cookie, url: "/api/notifications?limit=3" });
    const oldest = first.json.notifications[2].createdAt;
    const next = await call(list, { cookie, url: `/api/notifications?limit=3&before=${encodeURIComponent(oldest)}` });
    expect(next.json.notifications.map((n: { title: string }) => n.title)).toEqual(["Notification 2", "Notification 1"]);
    expect(next.json.hasMore).toBe(false);
  });

  it("only shows your own notifications", async () => {
    const { user } = await createStudent();
    const { user: other } = await createStudent();
    const admin = await createAdmin();
    await seed(user, admin, 2);

    const res = await call(list, { cookie: await cookieFor(other), url: "/api/notifications" });
    expect(res.json.notifications).toHaveLength(0);
    expect(res.json.unreadCount).toBe(0);
  });
});
