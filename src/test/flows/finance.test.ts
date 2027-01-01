import mongoose from "mongoose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AuditLog from "@/models/AuditLog";
import Department from "@/models/Department";
import FinanceCounter from "@/models/FinanceCounter";
import StudentInvoice, { IStudentInvoice } from "@/models/StudentInvoice";
import User from "@/models/User";
import { GET as collectionsRoute } from "@/app/api/admin/finance/collections/route";
import { POST as exportCollectionsRoute } from "@/app/api/admin/finance/collections/export/route";
import { POST as exportInvoicesRoute } from "@/app/api/admin/finance/invoices/export/route";
import { GET as invoicesRoute } from "@/app/api/admin/finance/invoices/route";
import { GET as invoiceRoute } from "@/app/api/admin/finance/invoices/[id]/route";
import { POST as payRoute } from "@/app/api/admin/finance/invoices/[id]/payments/route";
import { POST as refundRoute } from "@/app/api/admin/finance/invoices/[id]/refunds/route";
import { POST as adjustRoute } from "@/app/api/admin/finance/invoices/[id]/adjustments/route";
import { POST as voidRoute } from "@/app/api/admin/finance/invoices/[id]/entries/[entryId]/void/route";
import { GET as schedulesRoute, POST as createRoute } from "@/app/api/admin/finance/schedules/route";
import { POST as archiveRoute } from "@/app/api/admin/finance/schedules/[id]/archive/route";
import { POST as issueRoute } from "@/app/api/admin/finance/schedules/[id]/issue/route";
import { GET as parentRoute } from "@/app/api/parents/me/finance/route";
import { GET as studentRoute } from "@/app/api/students/me/finance/route";
import { DELETE as deleteStudentRoute } from "@/app/api/students/[id]/route";
import { collegeDateISO } from "@/lib/utils";
import { balanceOf } from "@/server/finance/ledger";
import { exportCollections, exportInvoices } from "@/server/finance/reports";
import { upgradeFinanceRecords } from "@/server/finance/upgrade";
import { call, cookieFor, createAdmin, createParent, createStudent, createTeacher } from "../api";
import { setupTestDatabase } from "../db";
import { connectPlatform, makeKey, signInstruction } from "../platform";
import { PUT as configRoute } from "@/app/api/platform/config/route";
import { forgetSettings } from "@/server/platform/settings";

setupTestDatabase();

const TODAY = collegeDateISO();
const id = () => crypto.randomUUID();
let admin: string;
let adminUser: { _id: mongoose.Types.ObjectId };

beforeEach(async () => {
  adminUser = await createAdmin({ name: "Meera" });
  admin = await cookieFor(adminUser as never);
});

const send = (handler: Parameters<typeof call>[0], params: Record<string, string>, body?: unknown, cookie = admin) => call(handler, { method: "POST", params, body, cookie });

async function schedule(more: Record<string, unknown> = {}) {
  const made = await send(createRoute, {}, { name: "Tuition", academicYear: "2026-27", dueDate: "2026-07-01", items: [{ label: "Tuition", amount: 900.5 }, { label: "Lab", amount: 99.5 }], ...more });
  expect(made.status, JSON.stringify(made.json)).toBe(200);
  return made.json.id as string;
}
const issue = (schedule: string) => send(issueRoute, { id: schedule });

async function billed(more: Record<string, unknown> = {}) {
  const { user } = await createStudent({ name: "Asha" });
  await issue(await schedule(more));
  const invoice = await StudentInvoice.findOne({ studentId: user._id }).lean<IStudentInvoice>();
  return { user, invoice: invoice!._id.toString() };
}
const pay = (invoice: string, amount: number, more: Record<string, unknown> = {}) => send(payRoute, { id: invoice }, { amount, method: "cash", on: TODAY, requestId: id(), ...more });
const adjust = (invoice: string, kind: string, amount: number) => send(adjustRoute, { id: invoice }, { kind, amount, reason: "Agreed by office", requestId: id(), ...(kind === "discount" && { discountType: "scholarship" }) });
const refund = (invoice: string, amount: number) => send(refundRoute, { id: invoice }, { amount, method: "upi", on: TODAY, reason: "Overpaid", requestId: id() });
const cancel = (invoice: string, entryId: string) => send(voidRoute, { id: invoice, entryId }, { reason: "Typed wrong" });

/** The saved balance must always be what the history adds up to. */
async function expectReconciled() {
  for (const invoice of await StudentInvoice.find().lean<IStudentInvoice[]>()) expect(invoice).toMatchObject(balanceOf(invoice));
}

describe("issuing", () => {
  it("bills only the matching class, once each, with numbers in order", async () => {
    const students = await Promise.all([createStudent(), createStudent(), createStudent({ year: 3 }), createStudent({ section: "Section 2" })]);
    await Department.create({ id: "cse", name: "Computer Science", branch: "CSE" }).catch(() => null);
    const fee = await schedule({ year: 2, section: "Section 1", branch: "CSE" });
    expect((await issue(fee)).json).toEqual({ issued: 2, alreadyIssued: 0 });
    expect((await issue(fee)).json).toEqual({ issued: 0, alreadyIssued: 2 });
    await createStudent();
    expect((await issue(fee)).json).toEqual({ issued: 1, alreadyIssued: 2 });
    const invoices = await StudentInvoice.find().sort({ number: 1 }).lean<IStudentInvoice[]>();
    expect(invoices.map((invoice) => invoice.number)).toEqual(["INV-000001", "INV-000002", "INV-000003"]);
    expect(invoices[0]).toMatchObject({ total: 1000, outstanding: 1000, status: "unpaid", section: "Section 1", rollNo: expect.stringContaining("25CSE") });
    expect(invoices.map((invoice) => String(invoice.studentId))).not.toContain(String(students[2].user._id));
  });

  it("does not duplicate or miss anyone when two admins issue at once", async () => {
    await Promise.all(Array.from({ length: 12 }, () => createStudent()));
    const fee = await schedule();
    const results = await Promise.all([issue(fee), issue(fee), issue(fee)]);
    expect(results.map((result) => result.status)).toEqual([200, 200, 200]);
    expect(results.reduce((sum, result) => sum + result.json.issued, 0)).toBe(12);
    expect(await StudentInvoice.countDocuments()).toBe(12);
    expect(new Set(await StudentInvoice.distinct("number")).size).toBe(12);
  });

  it("leaves out children who haven't joined by that year, and leavers", async () => {
    const [early, now, left] = await Promise.all([createStudent(), createStudent(), createStudent()]);
    await User.updateOne({ _id: early.user._id }, { startsFrom: 2027 });
    await User.updateOne({ _id: now.user._id }, { startsFrom: 2026 });
    await User.updateOne({ _id: left.user._id }, { role: "former" });
    expect((await issue(await schedule())).json.issued).toBe(1);
    expect((await issue(await schedule({ academicYear: "2027-28" }))).json.issued).toBe(2);
  });

  it("refuses an archived schedule and an unknown class, but still takes money for issued invoices", async () => {
    const { invoice } = await billed();
    const fee = (await call(schedulesRoute, { cookie: admin })).json[0];
    expect(fee).toMatchObject({ issuedCount: 1, billed: 1000, collected: 0 });
    await send(archiveRoute, { id: fee.id });
    expect((await issue(fee.id)).status).toBe(400);
    expect((await pay(invoice, 10)).status).toBe(200);
    expect((await send(createRoute, {}, { name: "X", academicYear: "2026-27", dueDate: TODAY, items: [{ label: "A", amount: 1 }], branch: "NOPE", year: 1 })).status).toBe(400);
  });
});

describe("payments", () => {
  it("records part and full payments with receipts in order", async () => {
    const { invoice } = await billed();
    const first = await pay(invoice, 400.25, { reference: "R1", note: "Father paid" });
    expect(first.json).toMatchObject({ entryNumber: "RCP-000001", invoice: { status: "partial", paid: 400.25, outstanding: 599.75 } });
    expect(first.json.invoice.entries[0]).toMatchObject({ by: "Meera", note: "Father paid", on: TODAY, voided: null });
    expect((await pay(invoice, 599.76)).status).toBe(400);
    expect((await pay(invoice, 599.75)).json).toMatchObject({ entryNumber: "RCP-000002", invoice: { status: "paid", outstanding: 0, nextDueDate: null } });
    expect((await pay(invoice, 1)).status).toBe(400);
    expect((await pay(invoice, 1, { on: "2999-01-01" })).status).toBe(400);
    await expectReconciled();
  });

  it("never overpays when admins collect at the same moment", async () => {
    const { invoice } = await billed();
    const results = await Promise.all([600, 600, 600, 600].map((amount) => pay(invoice, amount)));
    expect(results.map((result) => result.status).sort()).toEqual([200, 400, 400, 400]);
    const small = await Promise.all([100, 100, 100].map((amount) => pay(invoice, amount)));
    expect(small.map((result) => result.status)).toEqual([200, 200, 200]);
    expect((await call(invoiceRoute, { params: { id: invoice }, cookie: admin })).json).toMatchObject({ paid: 900, outstanding: 100 });
    await expectReconciled();
  });

  it("records a double click once", async () => {
    const { invoice } = await billed();
    const requestId = id();
    const results = await Promise.all([1, 2, 3].map(() => pay(invoice, 100, { requestId })));
    expect(new Set(results.map((result) => result.json.entryId)).size).toBe(1);
    expect(results[0].json.invoice.paid).toBe(100);
    expect(await AuditLog.countDocuments({ description: /Received/ })).toBe(1);
    expect((await pay(invoice, 200, { requestId })).status).toBe(409);
  });

  it("moves past the highest number in use if a counter is lost", async () => {
    const { invoice } = await billed();
    await pay(invoice, 10);
    await pay(invoice, 10);
    await FinanceCounter.deleteMany({});
    expect((await pay(invoice, 10)).json.entryNumber).toBe("RCP-000003");
    await createStudent();
    await issue(await schedule({ name: "Second" }));
    const numbers = (await StudentInvoice.find().lean<IStudentInvoice[]>()).map((row) => row.number);
    expect(new Set(numbers).size).toBe(3);
    await expectReconciled();
  });
});

describe("corrections", () => {
  it("voids once, keeps the record and never reuses the number", async () => {
    const { invoice } = await billed();
    const first = (await pay(invoice, 300)).json.entryId;
    await pay(invoice, 200);
    const results = await Promise.all([cancel(invoice, first), cancel(invoice, first)]);
    expect(results.map((result) => result.status).sort()).toEqual([200, 409]);
    const after = (await call(invoiceRoute, { params: { id: invoice }, cookie: admin })).json;
    expect(after).toMatchObject({ paid: 200, outstanding: 800, status: "partial" });
    expect(after.entries[0]).toMatchObject({ number: "RCP-000001", amount: 300, voided: { by: "Meera", reason: "Typed wrong" } });
    expect((await pay(invoice, 300)).json.entryNumber).toBe("RCP-000003");
    expect((await send(voidRoute, { id: invoice, entryId: first }, { reason: "" })).status).toBe(400);
    expect((await cancel(invoice, invoice)).status).toBe(404);
    await expectReconciled();
  });

  it("handles a late fee, a discount after payment, and refunding the credit", async () => {
    const { invoice } = await billed({ dueDate: "2020-07-01" });
    expect((await adjust(invoice, "late_fee", 50)).json.invoice).toMatchObject({ due: 1050, lateFees: 50, total: 1000 });
    const paid = (await pay(invoice, 1050)).json.entryId;
    expect((await refund(invoice, 1)).status).toBe(400);
    expect((await adjust(invoice, "discount", 200)).json.invoice).toMatchObject({ due: 850, credit: 200, outstanding: 0, status: "paid" });
    const refunds = await Promise.all([refund(invoice, 150), refund(invoice, 150)]);
    expect(refunds.map((result) => result.status).sort()).toEqual([200, 400]);
    expect(refunds.find((result) => result.status === 200)!.json.entryNumber).toBe("RFD-000001");
    expect((await cancel(invoice, paid)).status).toBe(409);
    await expectReconciled();
  });
});

describe("reports", () => {
  it("agree with the invoices, the filters and the downloads", async () => {
    await Promise.all([createStudent({ name: "=Bad, Name" }), createStudent({ year: 3 })]);
    const { invoice, user } = await billed({ dueDate: "2020-07-01" });
    const other = (await StudentInvoice.findOne({ studentId: { $ne: user._id }, year: 2 }).lean<IStudentInvoice>())!._id.toString();
    await pay(invoice, 1000);
    await adjust(invoice, "discount", 100);
    await refund(invoice, 60);
    await cancel(other, (await pay(other, 70, { method: "cheque" })).json.entryId);
    await pay(other, 0.1, { on: "2026-01-05" });

    const list = async (query: string) => (await call(invoicesRoute, { url: `/x?${query}`, cookie: admin })).json;
    const { totals } = await list("");
    expect(totals).toEqual({ count: 3, billed: 3000, lateFees: 0, discounts: 100, collected: 940.1, outstanding: 1999.9, credit: 40 });
    expect(totals.billed + totals.lateFees - totals.discounts - totals.collected).toBeCloseTo(totals.outstanding - totals.credit, 2);
    expect((await list("status=overdue")).totals.count).toBe(2);
    expect((await list("status=credit")).totals.count).toBe(1);
    expect((await list("year=3")).totals.count).toBe(1);
    expect((await list("search=Asha")).invoices.map((row: { id: string }) => row.id)).toEqual([invoice]);
    expect((await list("search=RCP-000001")).totals.count).toBe(1);
    expect((await list("page=2")).invoices).toEqual([]);

    const report = (await call(collectionsRoute, { url: `/x?from=${TODAY}&to=${TODAY}`, cookie: admin })).json;
    expect(report).toMatchObject({ count: 3, received: 1000, refunded: 60, net: 940 });
    expect(report.byMethod).toEqual([{ method: "cash", received: 1000, refunded: 0 }, { method: "upi", received: 0, refunded: 60 }]);
    expect(report.rows.filter((row: { voidReason: string | null }) => row.voidReason)).toHaveLength(1);
    expect((await call(collectionsRoute, { url: "/x?from=2026-02-01&to=2026-01-01", cookie: admin })).status).toBe(400);

    const file = await send(exportCollectionsRoute, {}, { from: TODAY, to: TODAY });
    expect(file.response.headers.get("content-type")).toContain("text/csv");
    const counted = String(file.json).trim().split("\r\n").slice(1).map((line) => Number(line.split(",")[4]));
    expect(counted.reduce((sum, amount) => sum + amount, 0)).toBe(940);
    expect(String((await send(exportInvoicesRoute, {}, {})).json)).toContain(`"'=Bad, Name"`);
    expect(await AuditLog.countDocuments({ entityType: "FinanceExport" })).toBe(2);
    const actor = { userId: String(adminUser._id), role: "admin" } as never;
    await expect(exportInvoices(actor, { page: 1 }, 2)).rejects.toThrow(/Narrow/);
    await expect(exportCollections(actor, { page: 1, from: "2020-01-01" }, 1)).rejects.toThrow(/Narrow/);
    await expectReconciled();
  });
});

describe("who can see what", () => {
  it("shows the family the same balance as the admin, without voided entries or staff notes", async () => {
    const { user, invoice } = await billed();
    await createStudent({ name: "Other" });
    await cancel(invoice, (await pay(invoice, 50)).json.entryId);
    await pay(invoice, 300, { note: "Private note" });
    await adjust(invoice, "discount", 100);
    const own = await call(studentRoute, { cookie: await cookieFor(user) });
    const parent = await cookieFor(await createParent([user._id]));
    const theirs = await call(parentRoute, { url: `/x?child=${user._id}`, cookie: parent });
    expect(theirs.json).toEqual(own.json);
    expect(own.json).toHaveLength(1);
    expect(own.json[0]).toMatchObject({ outstanding: 600, paid: 300, discounts: 100 });
    expect(own.json[0].entries).toHaveLength(2);
    expect(JSON.stringify(own.json)).not.toMatch(/Private note|Agreed by office|Typed wrong|Meera/);
  });

  it("keeps every admin route to admins", async () => {
    const { user, invoice } = await billed();
    const others = await Promise.all([cookieFor(user), cookieFor((await createTeacher()).user), cookieFor(await createParent([user._id]))]);
    for (const cookie of others) {
      for (const handler of [schedulesRoute, invoicesRoute, collectionsRoute, invoiceRoute]) expect((await call(handler, { params: { id: invoice }, cookie })).status).toBe(403);
      for (const handler of [createRoute, issueRoute, archiveRoute, payRoute, refundRoute, adjustRoute, voidRoute, exportInvoicesRoute, exportCollectionsRoute]) {
        expect((await send(handler, { id: invoice, entryId: invoice }, {}, cookie)).status).toBe(403);
      }
    }
    expect((await call(invoicesRoute)).status).toBe(401);
  });

  it("keeps readable invoices after the student is deleted", async () => {
    const { user, invoice } = await billed();
    await pay(invoice, 100);
    const removed = await call(deleteStudentRoute, { method: "DELETE", params: { id: String(user._id) }, cookie: admin });
    expect(removed.status).toBe(200);
    expect((await call(invoiceRoute, { params: { id: invoice }, cookie: admin })).json).toMatchObject({ studentName: "Asha", paid: 100 });
    expect((await call(invoicesRoute, { url: "/x?search=asha", cookie: admin })).json.totals.count).toBe(1);
  });
});

describe("upgrading old records", () => {
  it("numbers old invoices, keeps receipt numbers and leaves mismatches alone", async () => {
    const { user } = await createStudent({ name: "Asha" });
    const base = { studentId: user._id, scheduleName: "Old", academicYear: "2025-26", dueDate: new Date("2025-07-01"), items: [{ label: "Fee", amount: 500 }], total: 500, createdAt: new Date() };
    const good = new mongoose.Types.ObjectId();
    const bad = new mongoose.Types.ObjectId();
    const db = mongoose.connection.db!;
    await db.collection("studentinvoices").insertMany([
      { ...base, _id: good, scheduleId: new mongoose.Types.ObjectId(), paid: 200, status: "partial" },
      { ...base, _id: bad, scheduleId: new mongoose.Types.ObjectId(), paid: 100, status: "partial" },
    ]);
    const receipt = { invoiceId: good, method: "cash", receivedAt: new Date("2025-07-01T20:00:00Z"), receivedBy: adminUser._id, createdAt: new Date() };
    await db.collection("feepayments").insertMany([
      { ...receipt, receiptNumber: "RCP-2025-AAAA", amount: 200 },
      { ...receipt, receiptNumber: "RCP-2025-BBBB", amount: 50, voidedAt: new Date(), voidedBy: adminUser._id, voidReason: "Wrong" },
    ]);

    expect((await call(invoicesRoute, { url: "/x", cookie: admin })).json.totals).toMatchObject({ outstanding: 700 });
    expect((await pay(String(good), 10)).status).toBe(409);
    expect(await upgradeFinanceRecords(false)).toMatchObject({ found: 2, ready: 1, receipts: 2 });
    expect(await StudentInvoice.countDocuments({ number: { $exists: true } })).toBe(0);

    const result = await upgradeFinanceRecords(true);
    expect(result.problems).toHaveLength(1);
    expect(await upgradeFinanceRecords(true)).toMatchObject({ found: 1, ready: 0 });
    const upgraded = (await call(invoiceRoute, { params: { id: String(good) }, cookie: admin })).json;
    expect(upgraded).toMatchObject({ number: "INV-000001", studentName: "Asha", paid: 200, outstanding: 300 });
    expect(upgraded.entries[0]).toMatchObject({ number: "RCP-2025-AAAA", on: "2025-07-02", by: "Meera" });
    expect((await pay(String(good), 300)).json).toMatchObject({ entryNumber: "RCP-000001", invoice: { status: "paid" } });
  });
});

describe("with the module switched off", () => {
  afterEach(() => { vi.unstubAllEnvs(); forgetSettings(); });

  it("refuses the admin, student and parent APIs, and keeps the invoices", async () => {
    const { user, invoice } = await billed();
    const key = await makeKey();
    connectPlatform(key);
    forgetSettings();
    const rawBody = JSON.stringify({ version: 1, plan: "premium", added: [], removed: ["finance"], status: "active", message: "" });
    const token = await signInstruction(key, { act: "config", body: rawBody });
    expect((await call(configRoute, { method: "PUT", url: "/api/platform/config", rawBody, headers: { authorization: `Bearer ${token}` } })).status).toBe(200);

    const off = await Promise.all([
      call(invoicesRoute, { url: "/api/admin/finance/invoices", cookie: admin }),
      call(payRoute, { method: "POST", url: `/api/admin/finance/invoices/${invoice}/payments`, params: { id: invoice }, body: { amount: 10, method: "cash", on: TODAY, requestId: id() }, cookie: admin }),
      call(studentRoute, { url: "/api/students/me/finance", cookie: await cookieFor(user as never) }),
      call(parentRoute, { url: `/api/parents/me/finance?child=${user._id}`, cookie: await cookieFor(await createParent([user._id] as never) as never) }),
    ]);
    for (const reply of off) expect(reply.status, JSON.stringify(reply.json)).toBeGreaterThanOrEqual(403);
    expect(await StudentInvoice.countDocuments({ paid: 0 })).toBe(1);
  });
});
