// Student fees: words, money helpers and response shapes shared by the server and the screens.
// Safe for the browser: no database imports.

export const PAYMENT_METHODS = ["cash", "upi", "bank_transfer", "cheque", "other"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: "Cash",
  upi: "UPI",
  bank_transfer: "Bank transfer",
  cheque: "Cheque",
  other: "Other",
};

export const DISCOUNT_TYPES = ["discount", "scholarship", "waiver"] as const;
export type DiscountType = (typeof DISCOUNT_TYPES)[number];
export const DISCOUNT_LABELS: Record<DiscountType, string> = { discount: "Discount", scholarship: "Scholarship", waiver: "Fee waiver" };

export type EntryKind = "payment" | "discount" | "late_fee" | "refund";
export type InvoiceStatus = "unpaid" | "partial" | "paid";
export const INVOICE_FILTERS = ["unpaid", "partial", "paid", "overdue", "credit"] as const;
export type InvoiceFilter = (typeof INVOICE_FILTERS)[number];

/** Largest single amount accepted, in rupees. */
export const MAX_AMOUNT = 100_000_000;
export const EXPORT_LIMIT = 10_000;
export const PAGE_SIZE = 50;

// Sums are done in whole paise: adding rupees as decimals drifts (0.1 + 0.2 is not 0.3).
export const toPaise = (rupees: number) => Math.round(rupees * 100);
export const toRupees = (paise: number) => paise / 100;
export const sumRupees = (amounts: number[]) => toRupees(amounts.reduce((total, amount) => total + toPaise(amount), 0));
/** True for an amount with at most two decimal places. */
export const isWholePaise = (rupees: number) => toRupees(toPaise(rupees)) === rupees;

/** "₹1,200" or "₹1,200.50". */
export function formatMoney(rupees: number): string {
  const digits = isWholePaise(rupees) && Number.isInteger(rupees) ? 0 : 2;
  return `₹${rupees.toLocaleString("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

export interface FeeItem {
  label: string;
  amount: number;
}

export interface Installment {
  label: string;
  dueDate: string;
  amount: number;
}

export interface FeeScheduleDTO {
  id: string;
  name: string;
  academicYear: string;
  dueDate: string;
  items: FeeItem[];
  installments: Installment[];
  total: number;
  branch: string | null;
  year: number | null;
  section: string | null;
  active: boolean;
  createdAt: string;
  issuedCount: number;
  billed: number;
  collected: number;
}

/** What a student or parent sees of one line of an invoice's history. */
export interface FamilyEntryDTO {
  id: string;
  kind: EntryKind;
  amount: number;
  on: string;
  number: string | null;
  method: PaymentMethod | null;
  reference: string | null;
  discountType: DiscountType | null;
}

export interface AdminEntryDTO extends FamilyEntryDTO {
  note: string | null;
  reason: string | null;
  by: string;
  at: string;
  voided: { by: string; at: string; reason: string } | null;
}

export interface InvoiceSummaryDTO {
  id: string;
  /** null only for a record made before invoices were numbered (see docs/student-fees.md). */
  number: string | null;
  scheduleName: string;
  academicYear: string;
  studentName: string;
  rollNo: string;
  className: string;
  total: number;
  lateFees: number;
  discounts: number;
  /** total + lateFees − discounts */
  due: number;
  /** payments − refunds */
  paid: number;
  outstanding: number;
  /** Paid more than is due, usually after a late discount. Can be refunded. */
  credit: number;
  status: InvoiceStatus;
  nextDueDate: string | null;
  overdue: boolean;
}

export interface InvoiceDTO<Entry = FamilyEntryDTO> extends InvoiceSummaryDTO {
  issuedAt: string;
  items: FeeItem[];
  installments: Installment[];
  entries: Entry[];
}

export interface InvoiceTotals {
  count: number;
  billed: number;
  lateFees: number;
  discounts: number;
  collected: number;
  outstanding: number;
  credit: number;
}

export interface InvoicePage {
  invoices: InvoiceSummaryDTO[];
  totals: InvoiceTotals;
  page: number;
  pages: number;
}

export interface CollectionRow {
  id: string;
  invoiceId: string;
  invoiceNumber: string | null;
  number: string | null;
  kind: "payment" | "refund";
  on: string;
  amount: number;
  method: PaymentMethod | null;
  reference: string | null;
  studentName: string;
  rollNo: string;
  className: string;
  scheduleName: string;
  by: string;
  voidReason: string | null;
}

export interface CollectionReport {
  from: string;
  to: string;
  rows: CollectionRow[];
  count: number;
  page: number;
  pages: number;
  /** Voided rows are listed but never counted in these. */
  received: number;
  refunded: number;
  net: number;
  byMethod: { method: PaymentMethod; received: number; refunded: number }[];
}

/** A bill reduced to nothing was never paid, so it isn't called "Paid". */
export function invoiceLabel(invoice: Pick<InvoiceSummaryDTO, "status" | "due" | "overdue">): string {
  if (invoice.status === "paid") return invoice.due === 0 ? "Waived" : "Paid";
  if (invoice.overdue) return "Overdue";
  return invoice.status === "partial" ? "Part paid" : "Unpaid";
}
