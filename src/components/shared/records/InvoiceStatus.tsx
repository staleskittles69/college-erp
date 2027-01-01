import { cn } from "@/lib/utils";
import { invoiceLabel, type InvoiceSummaryDTO } from "@/shared/finance";

export function InvoiceStatus({ invoice }: { invoice: Pick<InvoiceSummaryDTO, "status" | "due" | "overdue"> }) {
  const color =
    invoice.status === "paid" ? "bg-green-50 text-green-700" : invoice.overdue ? "bg-red-50 text-red-700" : invoice.status === "partial" ? "bg-amber-50 text-amber-700" : "bg-gray-100 text-gray-600";
  return <span className={cn("inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium", color)}>{invoiceLabel(invoice)}</span>;
}
