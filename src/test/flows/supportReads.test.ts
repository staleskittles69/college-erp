import fs from "fs";
import path from "path";
import { pathToFileURL } from "url";
import mongoose from "mongoose";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { setupTestDatabase } from "@/test/db";
import { call, cookieFor, createAdmin, createStudent, createTeacher } from "@/test/api";
import { connectPlatform, makeKey, signInstruction } from "@/test/platform";
import { POST as allow } from "@/app/api/admin/support-access/route";
import { POST as startVisit } from "@/app/api/platform/support/route";
import BusRoute from "@/models/BusRoute";
import Conversation from "@/models/Conversation";
import Forum from "@/models/Forum";
import HostelRoom from "@/models/HostelRoom";
import LeaveRequest from "@/models/LeaveRequest";
import StudentInvoice from "@/models/StudentInvoice";
import Subject from "@/models/Subject";
import Resource from "@/models/Resource";
import Test from "@/models/Test";

// A support visit may only read, and route() enforces that by refusing writes. That is only true if no
// GET handler changes data on the side, so this calls every one of them and watches the database.

// A school, because schools have every module.
vi.hoisted(() => void (process.env.NEXT_PUBLIC_INSTITUTION_TYPE = "school"));

// Uploaded files come from storage, which tests don't have.
vi.mock("@vercel/blob", () => ({ get: async () => ({ stream: new Response("file").body }), put: vi.fn(), del: vi.fn() }));
const FILE = "https://store.private.blob.vercel-storage.com/uploads/64b000000000000000000001/1-notes.pdf";

setupTestDatabase();
beforeAll(async () => connectPlatform(await makeKey().then((made) => (key = made))));
afterAll(() => {
  mongoose.set("debug", false);
  vi.unstubAllEnvs();
});
let key: Awaited<ReturnType<typeof makeKey>>;

const API = path.resolve("src/app/api");
const READS = /^(find|findOne|countDocuments|estimatedDocumentCount|distinct|aggregate|createIndex)$/;

const routeFiles = (fs.readdirSync(API, { recursive: true }) as string[])
  .filter((file) => path.basename(file) === "route.ts")
  .map((file) => file.replace(/\\/g, "/"))
  .filter((file) => /export const GET\b/.test(fs.readFileSync(path.join(API, file), "utf8")))
  .filter((file) => !file.startsWith("platform/")); // the panel's own, not reachable with a session

it("no page a support visit can open changes any data", async () => {
  const place = { branch: "PRIMARY", year: 8, section: "Section 1" };
  const admin = await createAdmin();
  const { user: teacherUser, teacher } = await createTeacher({
    department: "primary",
    teaching: [{ branch: place.branch, year: place.year, sections: [place.section] }],
  });
  const { user: student } = await createStudent(place);
  const day = new Date();
  const [room, bus, leave, subject, forum, conversation, test, resource, invoice] = await Promise.all([
    HostelRoom.create({ block: "A", roomNumber: "1", gender: "boys", sharing: 2, ac: false }),
    BusRoute.create({ routeNumber: "1", name: "North", annualFee: 100, capacity: 10 }),
    LeaveRequest.create({ teacherId: teacher._id, userId: teacherUser._id, teacherName: "T", department: "primary", fromDate: day, toDate: day, reason: "x" }),
    Subject.create({ name: "Maths", department: "primary" }),
    Forum.create({ name: "Chess", createdByUserId: student._id, createdByName: "S" }),
    Conversation.create({ kind: "group", isStaffGroup: true }),
    Test.create({ subject: "Maths", title: "Unit test", date: day, attachmentUrl: FILE }),
    Resource.create({ title: "Notes", subject: "Maths", branch: place.branch, year: place.year, fileUrl: FILE, fileName: "notes.pdf", uploadedBy: teacherUser._id }),
    StudentInvoice.create({ studentId: student._id, scheduleId: student._id, scheduleName: "Fee", academicYear: "2026-27", dueDate: day, items: [{ label: "Fee", amount: 1 }], total: 1 }),
  ]);
  const ids: Record<string, { toString(): string }> = {
    "admin/finance/invoices/[id]": invoice._id,
    "admin/hostel/rooms/[id]": room._id,
    "admin/transport/routes/[id]": bus._id,
    "admin/leave/[id]": leave._id,
    "admin/subjects/[id]": subject._id,
    "admin/teachers/[teacherId]/timetable": teacher._id,
    "forums/[id]": forum._id,
    "forums/[id]/messages": forum._id,
    "messages/conversations/[id]/messages": conversation._id,
    "students/[id]": student._id,
    "tests/[id]": test._id,
    "tests/[id]/file": test._id,
    "resources/[id]/file": resource._id,
  };
  const query = new URLSearchParams({
    branch: place.branch, year: "8", semester: "15", section: place.section, department: "primary",
    studentId: student._id.toString(), term: "1", academicYear: "2026", withCounts: "true",
  });

  await call(allow, { method: "POST", url: "/api/admin/support-access", cookie: await cookieFor(admin) });
  const token = await signInstruction(key, { act: "support", claims: { who: "Owner", why: "Test" } });
  const started = await call(startVisit, { method: "POST", url: "/api/platform/support", headers: { authorization: `Bearer ${token}` } });
  const cookie = started.response.headers.get("set-cookie")!.split(";")[0];

  const writes: string[] = [];
  const notRead: string[] = [];
  let current = "";
  mongoose.set("debug", (collection: string, method: string) => {
    if (!READS.test(method)) writes.push(`${current}: ${collection}.${method}`);
  });
  for (const file of routeFiles) {
    current = path.posix.dirname(file);
    const { GET } = await import(/* @vite-ignore */ pathToFileURL(path.join(API, file)).href);
    const id = (ids[current] ?? student._id).toString();
    const { status, json } = await call(GET, {
      url: `/api/${current.replace(/\[\w+\]/, id)}?${query}`,
      params: current.includes("[teacherId]") ? { teacherId: id } : { id },
      cookie,
    });
    // Pages for other roles answer 403; anything else must really have run.
    const source = fs.readFileSync(path.join(API, file), "utf8");
    const forOthers = /export const GET = route\(\s*\{\s*roles: \["(teacher|student|parent)"\]/.test(source);
    // Private messages stay private: support isn't a member of any conversation.
    const isPrivate = current === "messages/conversations/[id]/messages";
    if (status !== (forOthers || isPrivate ? 403 : 200)) notRead.push(`${current}: ${status} ${JSON.stringify(json)}`);
  }
  await new Promise((resolve) => setTimeout(resolve, 200)); // anything started but not waited for

  expect(notRead).toEqual([]);
  expect(writes).toEqual([]);
  expect(routeFiles.length).toBeGreaterThan(70);
});
