import mongoose from "mongoose";
import FeeSchedule, { IFeeSchedule } from "@/models/FeeSchedule";
import StudentInvoice, { IInvoiceEntry, IStudentInvoice } from "@/models/StudentInvoice";
import User from "@/models/User";
import type { JwtPayload } from "@/lib/jwt";
import { toIdString } from "@/lib/utils";
import { logAudit } from "@/server/audit/log";
import { findDepartmentByBranch } from "@/server/departments/repository";
import { badRequest, conflict, notFound } from "@/server/http/errors";
import { rollNumbersFor } from "@/server/students/repository";
import { say } from "@/shared/institution";
import { DISCOUNT_LABELS, formatMoney, sumRupees, type DiscountType, type EntryKind, type FeeItem, type FeeScheduleDTO, type PaymentMethod } from "@/shared/finance";
import { balanceOf, refuseEntry, refuseVoid } from "./ledger";
import { catchUp, isDuplicate, takeNumbers, type Series } from "./numbers";
import { installmentsOf, itemsOf, serializeForAdmin, serializeForFamily, serializeInvoice, today } from "./serialize";

const ISSUE_BATCH = 500;
const MAX_ENTRIES = 200;

// ── Fee schedules ──────────────────────────────────────────────────────────────────────────────

export interface ScheduleInput {
  name: string;
  academicYear: string;
  items: FeeItem[];
  installments: { label: string; dueDate: Date; amount: number }[];
  branch?: string;
  year?: number;
  section?: string;
}

export async function createFeeSchedule(actor: JwtPayload, input: ScheduleInput) {
  if (input.branch && !(await findDepartmentByBranch(input.branch))) throw badRequest(say("That branch doesn't exist"));
  const schedule = await FeeSchedule.create({ ...input, dueDate: input.installments[0].dueDate, createdBy: actor.userId });
  await logAudit(actor, "create", "FeeSchedule", `Created fee schedule: ${schedule.name} (${schedule.academicYear})`, toIdString(schedule._id));
  return serializeSchedule(schedule.toObject());
}

function serializeSchedule(schedule: IFeeSchedule, issued = { count: 0, billed: 0, collected: 0 }): FeeScheduleDTO {
  return {
    id: toIdString(schedule._id),
    name: schedule.name,
    academicYear: schedule.academicYear,
    dueDate: schedule.dueDate.toISOString().slice(0, 10),
    items: itemsOf(schedule),
    installments: installmentsOf(schedule),
    total: sumRupees(schedule.items.map((item) => item.amount)),
    branch: schedule.branch ?? null,
    year: schedule.year ?? null,
    section: schedule.section ?? null,
    active: schedule.active,
    createdAt: schedule.createdAt.toISOString(),
    issuedCount: issued.count,
    billed: sumRupees([issued.billed]),
    collected: sumRupees([issued.collected]),
  };
}

export async function listFeeSchedules() {
  const schedules = await FeeSchedule.find().sort({ createdAt: -1 }).limit(200).lean<IFeeSchedule[]>();
  const rows = await StudentInvoice.aggregate<{ _id: mongoose.Types.ObjectId; count: number; billed: number; collected: number }>([
    { $match: { scheduleId: { $in: schedules.map((schedule) => schedule._id) } } },
    {
      $group: {
        _id: "$scheduleId",
        count: { $sum: 1 },
        billed: { $sum: { $subtract: [{ $add: ["$total", { $ifNull: ["$lateFees", 0] }] }, { $ifNull: ["$discounts", 0] }] } },
        collected: { $sum: "$paid" },
      },
    },
  ]);
  const issued = new Map(rows.map((row) => [row._id.toString(), row]));
  return schedules.map((schedule) => serializeSchedule(schedule, issued.get(toIdString(schedule._id))));
}

export async function archiveFeeSchedule(actor: JwtPayload, scheduleId: string) {
  const schedule = await FeeSchedule.findByIdAndUpdate(scheduleId, { active: false }, { returnDocument: "after" }).lean<IFeeSchedule>();
  if (!schedule) throw notFound("Fee schedule not found");
  await logAudit(actor, "update", "FeeSchedule", `Archived fee schedule: ${schedule.name}`, scheduleId);
  return { success: true };
}

type Pupil = { _id: mongoose.Types.ObjectId; name: string; branch?: string; year?: number; section?: string };

/**
 * Bills every student in the schedule's class who doesn't have this invoice yet. Safe to repeat,
 * to run twice at once, or to run again after it was cut off: one invoice per student is enforced
 * by a unique index, and only the missing ones are added.
 */
export async function issueFeeSchedule(actor: JwtPayload, scheduleId: string) {
  const schedule = await FeeSchedule.findById(scheduleId).lean<IFeeSchedule>();
  if (!schedule) throw notFound("Fee schedule not found");
  if (!schedule.active) throw badRequest("This fee schedule is archived");
  // On a new database, wait for the unique indexes that stop a student being billed twice.
  await StudentInvoice.init();

  const filter: Record<string, unknown> = {
    role: "student",
    // Children admitted early aren't billed for a year before they join.
    startsFrom: { $not: { $gt: parseInt(schedule.academicYear, 10) } },
  };
  if (schedule.branch) filter.branch = schedule.branch;
  if (schedule.year) filter.year = schedule.year;
  if (schedule.section) filter.section = schedule.section;
  const pupils = await User.find(filter).select("name branch year section").sort({ branch: 1, year: 1, section: 1, rollNumber: 1 }).lean<Pupil[]>();

  let issued = 0;
  let missing = await withoutInvoice(schedule, pupils);
  for (let pass = 0; missing.length > 0 && pass < 5; pass++) {
    for (let start = 0; start < missing.length; start += ISSUE_BATCH) {
      issued += await issueBatch(actor, schedule, missing.slice(start, start + ISSUE_BATCH));
    }
    missing = await withoutInvoice(schedule, pupils);
  }
  await logAudit(actor, "update", "FeeSchedule", `Issued ${schedule.name} to ${issued} students`, scheduleId);
  if (missing.length > 0) throw conflict(`${missing.length} students could not be billed. Issue the schedule again to finish.`);
  return { issued, alreadyIssued: pupils.length - issued };
}

async function withoutInvoice(schedule: IFeeSchedule, pupils: Pupil[]) {
  const billed = await StudentInvoice.distinct("studentId", { scheduleId: schedule._id });
  const done = new Set(billed.map(String));
  return pupils.filter((pupil) => !done.has(pupil._id.toString()));
}

async function issueBatch(actor: JwtPayload, schedule: IFeeSchedule, pupils: Pupil[]): Promise<number> {
  const [numbers, rollNos] = await Promise.all([takeNumbers("invoice", pupils.length), rollNumbersFor(pupils.map((pupil) => pupil._id))]);
  const items = itemsOf(schedule);
  const total = sumRupees(items.map((item) => item.amount));
  const installments = installmentsOf(schedule).map((part) => ({ ...part, dueDate: new Date(part.dueDate) }));
  const balance = balanceOf({ total, installments, entries: [] });
  const invoices = pupils.map((pupil, index) => ({
    number: numbers[index],
    studentId: pupil._id,
    scheduleId: schedule._id,
    studentName: pupil.name,
    rollNo: rollNos.get(pupil._id.toString()) ?? "",
    branch: pupil.branch,
    year: pupil.year,
    section: pupil.section,
    scheduleName: schedule.name,
    academicYear: schedule.academicYear,
    dueDate: schedule.dueDate,
    items,
    installments,
    total,
    ...balance,
    issuedBy: actor.userId,
  }));
  try {
    return (await StudentInvoice.insertMany(invoices, { ordered: false })).length;
  } catch (error) {
    if (!isDuplicate(error)) throw error;
    // Someone else billed a few of these first, or the counter fell behind. The caller retries what's left.
    await catchUp("invoice");
    return (error as { insertedDocs?: unknown[] }).insertedDocs?.length ?? 0;
  }
}

// ── Changing an invoice ────────────────────────────────────────────────────────────────────────

const actorName = async (actor: JwtPayload) => (await User.findById(actor.userId).select("name").lean<{ name?: string }>())?.name ?? "Unknown";

async function loadInvoice(invoiceId: string) {
  const invoice = await StudentInvoice.findById(invoiceId).lean<IStudentInvoice>();
  if (!invoice) throw notFound("Invoice not found");
  return invoice;
}

/**
 * Runs `attempt` until it saves. It returns null when the invoice changed under it (another admin
 * got there first), and is then run again on the fresh invoice, so its checks always see the
 * latest balance.
 */
async function changeInvoice<T>(invoiceId: string, attempt: (invoice: IStudentInvoice) => Promise<T | null>): Promise<T> {
  for (let tries = 0; tries < 10; tries++) {
    const invoice = await loadInvoice(invoiceId);
    if (!invoice.number) throw conflict("This is an old-style invoice. Run the finance upgrade script before changing it.");
    const result = await attempt(invoice);
    if (result) return result;
  }
  throw conflict("This invoice is being changed by someone else. Refresh and try again.");
}

/** Saves a change to the history together with the balance it leads to, if nothing changed since `invoice` was read. */
async function save(invoice: IStudentInvoice, entries: IInvoiceEntry[], change: Record<string, unknown>, options: Record<string, unknown> = {}) {
  const { $set, ...rest } = change;
  const result = await StudentInvoice.updateOne(
    { _id: invoice._id, revision: invoice.revision },
    { ...rest, $set: { ...($set as object), ...balanceOf({ ...invoice, entries }) }, $inc: { revision: 1 } },
    { runValidators: true, ...options }
  );
  return result.modifiedCount === 1;
}

interface NewEntry {
  kind: EntryKind;
  amount: number;
  requestId: string;
  on?: Date;
  method?: PaymentMethod;
  reference?: string;
  note?: string;
  discountType?: DiscountType;
  reason?: string;
}

const SERIES: Partial<Record<EntryKind, Series>> = { payment: "receipt", refund: "refund" };

async function addEntry(actor: JwtPayload, invoiceId: string, input: NewEntry) {
  const byName = await actorName(actor);
  const series = SERIES[input.kind];
  let number: string | undefined;

  const { invoice, entry, isNew } = await changeInvoice(invoiceId, async (invoice) => {
    const repeat = invoice.entries.find((entry) => entry.requestId === input.requestId);
    if (repeat) {
      if (repeat.kind !== input.kind || repeat.amount !== input.amount) throw conflict("This form was already used. Close it and start again.");
      return { invoice, entry: repeat, isNew: false };
    }
    if (invoice.entries.length >= MAX_ENTRIES) throw badRequest("This invoice has too many entries to add another");

    const entry: IInvoiceEntry = { ...input, on: input.on ?? today(), _id: new mongoose.Types.ObjectId(), by: new mongoose.Types.ObjectId(actor.userId), byName, at: new Date() };
    const refused = refuseEntry(invoice, entry, today());
    if (refused) throw badRequest(refused);

    if (series) entry.number = number ??= (await takeNumbers(series))[0];
    try {
      // The unique index only compares different invoices, so a repeat within this one is checked here.
      const taken = !!number && invoice.entries.some((other) => other.number === number);
      if (!taken) {
        const saved = await save(invoice, [...invoice.entries, entry], { $push: { entries: entry } });
        return saved ? { invoice, entry, isNew: true } : null;
      }
    } catch (error) {
      if (!series || !isDuplicate(error)) throw error;
    }
    // The counter fell behind the numbers in use. Move it on and take a fresh one.
    await catchUp(series!);
    number = undefined;
    return null;
  });

  if (isNew) await logAudit(actor, "create", "StudentInvoice", describe(invoice, entry), invoiceId);
  return { entryId: entry._id.toString(), entryNumber: entry.number ?? null, invoice: await adminInvoice(invoiceId) };
}

function describe(invoice: IStudentInvoice, entry: IInvoiceEntry): string {
  const amount = formatMoney(entry.amount);
  switch (entry.kind) {
    case "payment":
      return `Received ${amount} for invoice ${invoice.number}; receipt ${entry.number}`;
    case "refund":
      return `Refunded ${amount} on invoice ${invoice.number}; refund ${entry.number}: ${entry.reason}`;
    case "discount":
      return `${DISCOUNT_LABELS[entry.discountType!]} of ${amount} on invoice ${invoice.number}: ${entry.reason}`;
    case "late_fee":
      return `Late fee of ${amount} on invoice ${invoice.number}: ${entry.reason}`;
  }
}

type Extra<K extends keyof NewEntry> = Pick<NewEntry, "amount" | "requestId"> & Required<Pick<NewEntry, K>> & Pick<NewEntry, "reference" | "note">;

export const recordFeePayment = (actor: JwtPayload, invoiceId: string, input: Extra<"on" | "method">) =>
  addEntry(actor, invoiceId, { ...input, kind: "payment" });

export const recordRefund = (actor: JwtPayload, invoiceId: string, input: Extra<"on" | "method" | "reason">) =>
  addEntry(actor, invoiceId, { ...input, kind: "refund" });

export const addDiscount = (actor: JwtPayload, invoiceId: string, input: Extra<"discountType" | "reason">) =>
  addEntry(actor, invoiceId, { ...input, kind: "discount" });

export const addLateFee = (actor: JwtPayload, invoiceId: string, input: Extra<"reason">) =>
  addEntry(actor, invoiceId, { ...input, kind: "late_fee" });

export async function voidEntry(actor: JwtPayload, invoiceId: string, entryId: string, reason: string) {
  const byName = await actorName(actor);
  const { invoice, entry } = await changeInvoice(invoiceId, async (invoice) => {
    const index = invoice.entries.findIndex((entry) => entry._id.toString() === entryId);
    if (index < 0) throw notFound("Entry not found");
    const refused = refuseVoid(invoice, index);
    if (refused) throw conflict(refused);
    const entry = invoice.entries[index];
    const details = { voidedAt: new Date(), voidedBy: new mongoose.Types.ObjectId(actor.userId), voidedByName: byName, voidReason: reason };
    const entries = invoice.entries.map((other) => (other === entry ? { ...entry, ...details } : other));
    const $set = Object.fromEntries(Object.entries(details).map(([field, value]) => [`entries.$[entry].${field}`, value]));
    return (await save(invoice, entries, { $set }, { arrayFilters: [{ "entry._id": entry._id }] })) ? { invoice, entry } : null;
  });
  const what = entry.number ?? (entry.kind === "late_fee" ? "a late fee" : "a discount");
  await logAudit(actor, "update", "StudentInvoice", `Voided ${what} of ${formatMoney(entry.amount)} on invoice ${invoice.number}: ${reason}`, invoiceId);
  return adminInvoice(invoiceId);
}

// ── Reading one invoice, or one student's ──────────────────────────────────────────────────────

export async function adminInvoice(invoiceId: string) {
  const invoice = await loadInvoice(invoiceId);
  return serializeInvoice(invoice, (invoice.entries ?? []).map(serializeForAdmin));
}

/** For the student and their parents: what counts today, without voided entries or staff notes. */
export async function studentInvoices(studentId: string) {
  const invoices = await StudentInvoice.find({ studentId }).sort({ dueDate: -1, createdAt: -1 }).limit(300).lean<IStudentInvoice[]>();
  return invoices.map((invoice) => serializeInvoice(invoice, (invoice.entries ?? []).filter((entry) => !entry.voidedAt).map(serializeForFamily)));
}
