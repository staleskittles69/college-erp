import mongoose from "mongoose";
import StudentInvoice, { IInvoiceEntry, IStudentInvoice } from "@/models/StudentInvoice";
import User from "@/models/User";
import { collegeDateISO } from "@/lib/utils";
import { rollNumbersFor } from "@/server/students/repository";
import { toPaise, type PaymentMethod } from "@/shared/finance";
import { balanceOf } from "./ledger";
import { takeNumbers } from "./numbers";
import { installmentsOf } from "./serialize";

interface OldPayment {
  _id: mongoose.Types.ObjectId;
  receiptNumber: string;
  amount: number;
  method: PaymentMethod;
  reference?: string;
  note?: string;
  receivedAt: Date;
  receivedBy: mongoose.Types.ObjectId;
  createdAt?: Date;
  voidedAt?: Date;
  voidedBy?: mongoose.Types.ObjectId;
  voidReason?: string;
}

/**
 * Brings invoices made by the first version of Student Fees up to date: gives them a number and
 * moves their receipts (keeping the old receipt numbers) from the "feepayments" collection into
 * the invoice. The old collection is left as it is. An invoice whose balance doesn't match its
 * receipts is skipped and reported, because only a person can say which one is right.
 */
export async function upgradeFinanceRecords(apply: boolean) {
  const old = await StudentInvoice.find({ number: { $exists: false } }).sort({ createdAt: 1, _id: 1 }).lean<IStudentInvoice[]>();
  const payments = mongoose.connection.db!.collection<OldPayment>("feepayments");
  const problems: string[] = [];
  let ready = 0;
  let receipts = 0;

  for (const invoice of old) {
    const rows = await payments.find({ invoiceId: invoice._id }).sort({ createdAt: 1 }).toArray();
    const people = await User.find({ _id: { $in: rows.flatMap((row) => [row.receivedBy, row.voidedBy]).filter(Boolean) } }).select("name").lean<{ _id: unknown; name: string }[]>();
    const nameOf = (id: unknown) => people.find((person) => String(person._id) === String(id))?.name ?? "Unknown";
    const entries: IInvoiceEntry[] = rows.map((row) => ({
      _id: row._id,
      kind: "payment",
      amount: row.amount,
      on: new Date(collegeDateISO(row.receivedAt)),
      number: row.receiptNumber,
      method: row.method,
      reference: row.reference,
      note: row.note,
      requestId: `old-${row._id}`,
      by: row.receivedBy,
      byName: nameOf(row.receivedBy),
      at: row.createdAt ?? row.receivedAt,
      ...(row.voidedAt && { voidedAt: row.voidedAt, voidedBy: row.voidedBy, voidedByName: nameOf(row.voidedBy), voidReason: row.voidReason }),
    }));
    const installments = installmentsOf(invoice).map((part) => ({ ...part, dueDate: new Date(part.dueDate) }));
    const balance = balanceOf({ total: invoice.total, installments, entries });
    if (toPaise(balance.paid) !== toPaise(invoice.paid) || balance.credit > 0) {
      problems.push(`Invoice ${invoice._id}: balance says ${invoice.paid} paid of ${invoice.total}, receipts add up to ${balance.paid}`);
      continue;
    }
    ready++;
    receipts += entries.length;
    if (!apply) continue;

    const pupil = await User.findById(invoice.studentId).select("name branch year section").lean<{ name: string; branch?: string; year?: number; section?: string }>();
    const rollNo = (await rollNumbersFor([invoice.studentId])).get(String(invoice.studentId));
    const [number] = await takeNumbers("invoice");
    await StudentInvoice.updateOne(
      { _id: invoice._id, number: { $exists: false }, paid: invoice.paid },
      { $set: { number, entries, installments, ...balance, revision: 0, studentName: pupil?.name, rollNo, branch: pupil?.branch, year: pupil?.year, section: pupil?.section } }
    );
  }
  return { found: old.length, ready, receipts, problems };
}
