import { classLabel } from "@/lib/academics";
import { collegeDateISO } from "@/lib/utils";
import type { IFeeSchedule } from "@/models/FeeSchedule";
import type { IInvoiceEntry, IStudentInvoice } from "@/models/StudentInvoice";
import { sumRupees, type AdminEntryDTO, type FamilyEntryDTO, type InvoiceSummaryDTO } from "@/shared/finance";
import { isOverdue } from "./ledger";

/** Today in the institution's time zone, as the UTC midnight that calendar dates are stored as. */
export const today = () => new Date(collegeDateISO());

const dateOnly = (date: Date) => date.toISOString().slice(0, 10);

export const className = (place: { branch?: string; year?: number; section?: string }) =>
  [place.branch, place.year ? classLabel(place.year) : "", place.section].filter(Boolean).join(" ");

/** Records made before installments existed have one due date for the whole amount. */
export function installmentsOf(record: Pick<IStudentInvoice, "installments" | "dueDate" | "items">) {
  const list = record.installments?.length ? record.installments : [{ label: "Full payment", dueDate: record.dueDate, amount: sumRupees(record.items.map((item) => item.amount)) }];
  return list.map(({ label, dueDate, amount }) => ({ label, dueDate: dateOnly(dueDate), amount }));
}

export const itemsOf = (record: Pick<IFeeSchedule, "items">) => record.items.map(({ label, amount }) => ({ label, amount }));

export function serializeSummary(invoice: IStudentInvoice): InvoiceSummaryDTO {
  const lateFees = invoice.lateFees ?? 0;
  const discounts = invoice.discounts ?? 0;
  const outstanding = invoice.outstanding ?? sumRupees([invoice.total, -invoice.paid]);
  const nextDueDate = invoice.number ? invoice.nextDueDate ?? null : outstanding > 0 ? invoice.dueDate : null;
  return {
    id: invoice._id.toString(),
    number: invoice.number ?? null,
    scheduleName: invoice.scheduleName,
    academicYear: invoice.academicYear,
    studentName: invoice.studentName ?? "Unknown student",
    rollNo: invoice.rollNo ?? "",
    className: className(invoice),
    total: invoice.total,
    lateFees,
    discounts,
    due: sumRupees([invoice.total, lateFees, -discounts]),
    paid: invoice.paid,
    outstanding,
    credit: invoice.credit ?? 0,
    status: invoice.status,
    nextDueDate: nextDueDate && dateOnly(nextDueDate),
    overdue: isOverdue(nextDueDate, today()),
  };
}

/** Notes, reasons and staff names stay with the admin. */
export function serializeForFamily(entry: IInvoiceEntry): FamilyEntryDTO {
  return {
    id: entry._id.toString(),
    kind: entry.kind,
    amount: entry.amount,
    on: dateOnly(entry.on),
    number: entry.number ?? null,
    method: entry.method ?? null,
    reference: entry.reference || null,
    discountType: entry.discountType ?? null,
  };
}

export function serializeForAdmin(entry: IInvoiceEntry): AdminEntryDTO {
  return {
    ...serializeForFamily(entry),
    note: entry.note || null,
    reason: entry.reason || null,
    by: entry.byName,
    at: entry.at.toISOString(),
    voided: entry.voidedAt ? { by: entry.voidedByName ?? "Unknown", at: entry.voidedAt.toISOString(), reason: entry.voidReason ?? "" } : null,
  };
}

export function serializeInvoice<Entry>(invoice: IStudentInvoice, entries: Entry[]) {
  return {
    ...serializeSummary(invoice),
    issuedAt: invoice.createdAt.toISOString(),
    items: itemsOf(invoice),
    installments: installmentsOf(invoice),
    entries,
  };
}
