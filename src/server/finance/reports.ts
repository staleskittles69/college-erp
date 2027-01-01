import mongoose from "mongoose";
import StudentInvoice, { IInvoiceEntry, IStudentInvoice } from "@/models/StudentInvoice";
import type { JwtPayload } from "@/lib/jwt";
import { collegeDateISO, escapeRegex } from "@/lib/utils";
import { logAudit } from "@/server/audit/log";
import { badRequest } from "@/server/http/errors";
import { studentUserIdsMatching } from "@/server/students/repository";
import {
  EXPORT_LIMIT, METHOD_LABELS, PAGE_SIZE, PAYMENT_METHODS, invoiceLabel, sumRupees,
  type CollectionReport, type CollectionRow, type InvoiceFilter, type InvoicePage, type InvoiceTotals, type PaymentMethod,
} from "@/shared/finance";
import { toCsv } from "@/shared/csv";
import { className, serializeSummary, today } from "./serialize";

interface ClassFilter {
  branch?: string;
  year?: number;
  section?: string;
}

export interface InvoiceQuery extends ClassFilter {
  status?: InvoiceFilter;
  search?: string;
  scheduleId?: string;
  page: number;
}

/** The class is the one the student was in when billed. */
function classMatch({ branch, year, section }: ClassFilter): Record<string, unknown> {
  return { ...(branch && { branch }), ...(year && { year }), ...(section && { section }) };
}

async function invoiceMatch(query: InvoiceQuery): Promise<Record<string, unknown>> {
  const match: Record<string, unknown> = classMatch(query);
  if (query.scheduleId) match.scheduleId = new mongoose.Types.ObjectId(query.scheduleId);
  if (query.status === "overdue") match.nextDueDate = { $lt: today(), $ne: null };
  else if (query.status === "credit") match.credit = { $gt: 0 };
  else if (query.status) match.status = query.status;
  if (query.search) {
    const pattern = { $regex: escapeRegex(query.search), $options: "i" };
    match.$or = [
      { number: pattern },
      { studentName: pattern },
      { rollNo: pattern },
      { "entries.number": pattern },
      // Finds a student by the name they have now, if it changed since they were billed.
      { studentId: { $in: await studentUserIdsMatching(query.search) } },
    ];
  }
  return match;
}

const SORT = { dueDate: -1, _id: -1 } as const;

export async function invoicePage(query: InvoiceQuery): Promise<InvoicePage> {
  const match = await invoiceMatch(query);
  const zero = (field: string) => ({ $sum: { $ifNull: [field, 0] } });
  const [invoices, [sums]] = await Promise.all([
    StudentInvoice.find(match).sort(SORT).skip((query.page - 1) * PAGE_SIZE).limit(PAGE_SIZE).select("-entries").lean<IStudentInvoice[]>(),
    StudentInvoice.aggregate<InvoiceTotals>([
      { $match: match },
      {
        $group: {
          _id: null,
          count: { $sum: 1 },
          billed: { $sum: "$total" },
          lateFees: zero("$lateFees"),
          discounts: zero("$discounts"),
          collected: { $sum: "$paid" },
          outstanding: { $sum: { $ifNull: ["$outstanding", { $subtract: ["$total", "$paid"] }] } },
          credit: zero("$credit"),
        },
      },
    ]),
  ]);
  const count = sums?.count ?? 0;
  const money = (value = 0) => sumRupees([value]);
  return {
    invoices: invoices.map(serializeSummary),
    totals: {
      count,
      billed: money(sums?.billed),
      lateFees: money(sums?.lateFees),
      discounts: money(sums?.discounts),
      collected: money(sums?.collected),
      outstanding: money(sums?.outstanding),
      credit: money(sums?.credit),
    },
    page: query.page,
    pages: Math.max(1, Math.ceil(count / PAGE_SIZE)),
  };
}

export interface CollectionQuery extends ClassFilter {
  from?: string;
  to?: string;
  method?: PaymentMethod;
  page: number;
}

/** Defaults to this month so far. */
function period(query: CollectionQuery) {
  const now = collegeDateISO();
  const to = query.to ?? now;
  return { from: query.from ?? `${to.slice(0, 7)}-01`, to };
}

type EntryRow = Pick<IStudentInvoice, "_id" | "number" | "studentName" | "rollNo" | "branch" | "year" | "section" | "scheduleName"> & { entries: IInvoiceEntry };

function collectionStages(query: CollectionQuery): mongoose.PipelineStage[] {
  const { from, to } = period(query);
  const on = { $gte: new Date(from), $lte: new Date(to) };
  const kind = { $in: ["payment", "refund"] };
  const method = query.method && { method: query.method };
  return [
    { $match: { ...classMatch(query), entries: { $elemMatch: { on, kind, ...method } } } },
    { $unwind: "$entries" },
    { $match: { "entries.on": on, "entries.kind": kind, ...(method && { "entries.method": query.method }) } },
  ];
}

function collectionRows(query: CollectionQuery, skip: number, limit: number) {
  return StudentInvoice.aggregate<EntryRow>([
    ...collectionStages(query),
    { $sort: { "entries.on": -1, "entries.at": -1, "entries._id": -1 } },
    { $skip: skip },
    { $limit: limit },
    { $project: { number: 1, studentName: 1, rollNo: 1, branch: 1, year: 1, section: 1, scheduleName: 1, entries: 1 } },
  ]).allowDiskUse(true);
}

function serializeRow(row: EntryRow): CollectionRow {
  const entry = row.entries;
  return {
    id: entry._id.toString(),
    invoiceId: row._id.toString(),
    invoiceNumber: row.number ?? null,
    number: entry.number ?? null,
    kind: entry.kind as "payment" | "refund",
    on: entry.on.toISOString().slice(0, 10),
    amount: entry.amount,
    method: entry.method ?? null,
    reference: entry.reference || null,
    studentName: row.studentName ?? "Unknown student",
    rollNo: row.rollNo ?? "",
    className: className(row),
    scheduleName: row.scheduleName,
    by: entry.byName,
    voidReason: entry.voidedAt ? entry.voidReason || "Voided" : null,
  };
}

export async function collectionReport(query: CollectionQuery): Promise<CollectionReport> {
  const [rows, groups] = await Promise.all([
    collectionRows(query, (query.page - 1) * PAGE_SIZE, PAGE_SIZE),
    StudentInvoice.aggregate<{ _id: { method: PaymentMethod; kind: string; voided: boolean }; amount: number; count: number }>([
      ...collectionStages(query),
      {
        $group: {
          _id: { method: "$entries.method", kind: "$entries.kind", voided: { $gt: ["$entries.voidedAt", null] } },
          amount: { $sum: "$entries.amount" },
          count: { $sum: 1 },
        },
      },
    ]),
  ]);
  const count = groups.reduce((total, group) => total + group.count, 0);
  const total = (kind: string, method?: PaymentMethod) =>
    sumRupees(groups.filter(({ _id }) => _id.kind === kind && !_id.voided && (!method || _id.method === method)).map((group) => group.amount));
  const received = total("payment");
  const refunded = total("refund");
  return {
    ...period(query),
    rows: rows.map(serializeRow),
    count,
    page: query.page,
    pages: Math.max(1, Math.ceil(count / PAGE_SIZE)),
    received,
    refunded,
    net: sumRupees([received, -refunded]),
    byMethod: PAYMENT_METHODS.map((method) => ({ method, received: total("payment", method), refunded: total("refund", method) })).filter(
      (row) => row.received || row.refunded
    ),
  };
}

// ── Downloads ──────────────────────────────────────────────────────────────────────────────────

function tooMany(count: number, limit: number) {
  if (count > limit) throw badRequest(`That's more than ${limit.toLocaleString("en-IN")} rows. Narrow the filters and download it in parts.`);
}

export async function exportInvoices(actor: JwtPayload, query: InvoiceQuery, limit = EXPORT_LIMIT) {
  const invoices = await StudentInvoice.find(await invoiceMatch(query)).sort(SORT).limit(limit + 1).select("-entries").lean<IStudentInvoice[]>();
  tooMany(invoices.length, limit);
  const rows = invoices.map(serializeSummary).map((invoice) => [
    invoice.number, invoice.studentName, invoice.rollNo, invoice.className, invoice.scheduleName, invoice.academicYear,
    invoice.total, invoice.lateFees, invoice.discounts, invoice.due, invoice.paid, invoice.outstanding, invoice.credit,
    invoiceLabel(invoice), invoice.nextDueDate,
  ]);
  await logAudit(actor, "create", "FinanceExport", `Downloaded ${rows.length} fee invoices`);
  return toCsv(
    ["Invoice", "Student", "Roll number", "Class when billed", "Fee", "Academic year", "Original amount", "Late fees", "Discounts", "Amount due", "Paid", "Outstanding", "Overpaid", "Status", "Next due date"],
    rows
  );
}

export async function exportCollections(actor: JwtPayload, query: CollectionQuery, limit = EXPORT_LIMIT) {
  const found = await collectionRows(query, 0, limit + 1);
  tooMany(found.length, limit);
  const rows = found.map(serializeRow).map((row) => [
    row.on, row.number, row.kind === "refund" ? "Refund" : "Payment", row.voidReason ? "Voided" : "Valid",
    // Signed and zero when voided, so adding up the column gives the report's net total.
    row.voidReason ? 0 : row.kind === "refund" ? -row.amount : row.amount, row.amount,
    row.method && METHOD_LABELS[row.method], row.reference, row.studentName, row.rollNo, row.className, row.scheduleName, row.invoiceNumber, row.by, row.voidReason,
  ]);
  const { from, to } = period(query);
  await logAudit(actor, "create", "FinanceExport", `Downloaded ${rows.length} fee collections, ${from} to ${to}`);
  return toCsv(
    ["Date", "Number", "Type", "Status", "Counted amount", "Entered amount", "Method", "Reference", "Student", "Roll number", "Class when billed", "Fee", "Invoice", "Recorded by", "Void reason"],
    rows
  );
}
