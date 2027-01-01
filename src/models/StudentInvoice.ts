import mongoose, { Schema, model, models } from "mongoose";
import { DISCOUNT_TYPES, PAYMENT_METHODS, type DiscountType, type EntryKind, type InvoiceStatus, type PaymentMethod } from "@/shared/finance";

/**
 * One line of an invoice's history. Never edited or deleted: a mistake is voided, which only adds
 * the void details. Who and why are kept here because the audit log forgets after 90 days.
 */
export interface IInvoiceEntry {
  _id: mongoose.Types.ObjectId;
  kind: EntryKind;
  amount: number;
  /** The calendar date it happened, as UTC midnight. */
  on: Date;
  /** Receipt number of a payment, or refund number. */
  number?: string;
  method?: PaymentMethod;
  reference?: string;
  note?: string;
  discountType?: DiscountType;
  reason?: string;
  /** Sent by the form, so a double click or a retry can't record the same thing twice. */
  requestId: string;
  by: mongoose.Types.ObjectId;
  byName: string;
  at: Date;
  voidedAt?: Date;
  voidedBy?: mongoose.Types.ObjectId;
  voidedByName?: string;
  voidReason?: string;
}

export interface IStudentInvoice {
  _id: mongoose.Types.ObjectId;
  /** Missing only on records made before numbering (scripts/upgrade-finance-records.ts adds it). */
  number?: string;
  studentId: mongoose.Types.ObjectId;
  scheduleId: mongoose.Types.ObjectId;
  // Copied when issued, so the invoice still reads right after a class change or a deleted student.
  studentName?: string;
  rollNo?: string;
  branch?: string;
  year?: number;
  section?: string;
  scheduleName: string;
  academicYear: string;
  dueDate: Date;
  items: { label: string; amount: number }[];
  installments: { label: string; dueDate: Date; amount: number }[];
  total: number;
  entries: IInvoiceEntry[];
  // Worked out from the entries by server/finance/ledger.ts and saved in the same write as them.
  lateFees: number;
  discounts: number;
  paid: number;
  outstanding?: number;
  credit: number;
  status: InvoiceStatus;
  nextDueDate?: Date | null;
  /** Goes up with every change; a write that expected an older one is refused. */
  revision: number;
  issuedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const money = { type: Number, default: 0, min: 0 };

const EntrySchema = new Schema<IInvoiceEntry>({
  kind: { type: String, enum: ["payment", "discount", "late_fee", "refund"], required: true },
  amount: { type: Number, required: true, min: 0.01 },
  on: { type: Date, required: true },
  number: String,
  method: { type: String, enum: PAYMENT_METHODS },
  reference: { type: String, maxlength: 100 },
  note: { type: String, maxlength: 500 },
  discountType: { type: String, enum: DISCOUNT_TYPES },
  reason: { type: String, maxlength: 300 },
  requestId: { type: String, required: true },
  by: { type: Schema.Types.ObjectId, ref: "User", required: true },
  byName: { type: String, required: true },
  at: { type: Date, required: true },
  voidedAt: Date,
  voidedBy: { type: Schema.Types.ObjectId, ref: "User" },
  voidedByName: String,
  voidReason: { type: String, maxlength: 300 },
});

const StudentInvoiceSchema = new Schema<IStudentInvoice>(
  {
    number: String,
    studentId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    scheduleId: { type: Schema.Types.ObjectId, ref: "FeeSchedule", required: true },
    studentName: String,
    rollNo: String,
    branch: String,
    year: Number,
    section: String,
    scheduleName: { type: String, required: true },
    academicYear: { type: String, required: true },
    dueDate: { type: Date, required: true },
    items: { type: [{ _id: false, label: { type: String, required: true }, amount: { type: Number, required: true, min: 0 } }], required: true },
    installments: [{ _id: false, label: { type: String, required: true }, dueDate: { type: Date, required: true }, amount: { type: Number, required: true, min: 0 } }],
    total: { type: Number, required: true, min: 0 },
    entries: [EntrySchema],
    lateFees: money,
    discounts: money,
    paid: money,
    outstanding: { type: Number, min: 0 },
    credit: money,
    status: { type: String, enum: ["unpaid", "partial", "paid"], default: "unpaid" },
    nextDueDate: { type: Date, default: null },
    revision: { type: Number, default: 0 },
    issuedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

StudentInvoiceSchema.index({ studentId: 1, academicYear: 1, dueDate: 1 });
StudentInvoiceSchema.index({ scheduleId: 1, studentId: 1 }, { unique: true });
// The last line of defence against a reused number. Partial, so invoices without one don't clash.
StudentInvoiceSchema.index({ number: 1 }, { unique: true, partialFilterExpression: { number: { $type: "string" } } });
StudentInvoiceSchema.index({ "entries.number": 1 }, { unique: true, partialFilterExpression: { "entries.number": { $type: "string" } } });
StudentInvoiceSchema.index({ dueDate: 1, _id: 1 });
StudentInvoiceSchema.index({ nextDueDate: 1 });
StudentInvoiceSchema.index({ "entries.on": 1 });

export default models.StudentInvoice ?? model<IStudentInvoice>("StudentInvoice", StudentInvoiceSchema);
