import { formatMoney, toPaise, toRupees, type EntryKind, type InvoiceStatus } from "@/shared/finance";

// The money rules for one invoice. Pure functions: everything is worked out from the original bill
// and its history, in whole paise, so a balance can always be rebuilt and checked.

export interface LedgerEntry {
  kind: EntryKind;
  amount: number;
  /** Calendar date, stored as UTC midnight. */
  on: Date;
  voidedAt?: Date | null;
}

export interface LedgerInvoice {
  total: number;
  installments: { dueDate: Date; amount: number }[];
  entries: LedgerEntry[];
}

export interface Balance {
  lateFees: number;
  discounts: number;
  paid: number;
  outstanding: number;
  credit: number;
  status: InvoiceStatus;
  /** Due date of the earliest amount still owed; null once nothing is. */
  nextDueDate: Date | null;
}

function sums(invoice: LedgerInvoice) {
  const of = (kind: EntryKind) =>
    invoice.entries.reduce((total, entry) => (entry.kind === kind && !entry.voidedAt ? total + toPaise(entry.amount) : total), 0);
  const lateFees = of("late_fee");
  const discounts = of("discount");
  return { lateFees, discounts, due: toPaise(invoice.total) + lateFees - discounts, paid: of("payment") - of("refund") };
}

export function balanceOf(invoice: LedgerInvoice): Balance {
  const { lateFees, discounts, due, paid } = sums(invoice);
  const outstanding = Math.max(0, due - paid);
  return {
    lateFees: toRupees(lateFees),
    discounts: toRupees(discounts),
    paid: toRupees(paid),
    outstanding: toRupees(outstanding),
    credit: toRupees(Math.max(0, paid - due)),
    status: outstanding === 0 ? "paid" : paid > 0 ? "partial" : "unpaid",
    nextDueDate: outstanding === 0 ? null : nextDueDate(invoice, paid + discounts),
  };
}

/** Payments and discounts cover the earliest due amount first. A late fee is due on the day it was added. */
function nextDueDate(invoice: LedgerInvoice, covered: number): Date | null {
  const charges = [
    ...invoice.installments.map(({ dueDate, amount }) => ({ dueDate, amount })),
    ...invoice.entries.filter((entry) => entry.kind === "late_fee" && !entry.voidedAt).map((entry) => ({ dueDate: entry.on, amount: entry.amount })),
  ].sort((first, second) => first.dueDate.getTime() - second.dueDate.getTime());
  let left = covered;
  for (const charge of charges) {
    left -= toPaise(charge.amount);
    if (left < 0) return charge.dueDate;
  }
  return null;
}

/** Overdue once the whole due date has passed. Both dates are UTC midnights. */
export const isOverdue = (nextDue: Date | null | undefined, today: Date) => !!nextDue && nextDue.getTime() < today.getTime();

/** Why this entry can't be added, or null when it can. */
export function refuseEntry(invoice: LedgerInvoice, entry: LedgerEntry, today: Date): string | null {
  const balance = balanceOf(invoice);
  const amount = toPaise(entry.amount);
  if (amount <= 0) return "The amount must be more than zero";
  if (entry.on.getTime() > today.getTime()) return "The date can't be in the future";
  if (entry.kind === "payment" && amount > toPaise(balance.outstanding)) {
    return balance.outstanding === 0 ? "Nothing is owed on this invoice" : `Only ${formatMoney(balance.outstanding)} is still owed on this invoice`;
  }
  if (entry.kind === "discount") {
    const { due } = sums(invoice);
    if (amount > due) return `The reduction can't be more than the ${formatMoney(toRupees(due))} billed`;
  }
  if (entry.kind === "late_fee" && !isOverdue(balance.nextDueDate, today)) return "A late fee can only be added to an overdue invoice";
  if (entry.kind === "refund" && amount > toPaise(balance.credit)) {
    return balance.credit === 0
      ? "This family hasn't overpaid. Add a discount or waiver first, or void the payment if it was entered by mistake."
      : `Only ${formatMoney(balance.credit)} has been overpaid`;
  }
  return null;
}

/** Why the entry at `index` can't be voided, or null when it can. */
export function refuseVoid(invoice: LedgerInvoice, index: number): string | null {
  if (invoice.entries[index].voidedAt) return "This entry has already been voided";
  const { due, paid } = sums({ ...invoice, entries: invoice.entries.filter((_, position) => position !== index) });
  if (paid < 0) return "This money has already been refunded. Void the refund first.";
  if (due < 0) return "A discount depends on this late fee. Void the discount first.";
  return null;
}
