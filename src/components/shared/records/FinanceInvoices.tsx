"use client";

import { useState } from "react";
import { Coins, Loader2 } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { useFetch } from "@/hooks/useFetch";
import { formatCalendarDate } from "@/lib/format/date";
import { DISCOUNT_LABELS, formatMoney, METHOD_LABELS, sumRupees, type FamilyEntryDTO, type InvoiceDTO } from "@/shared/finance";
import { FeeReceipt } from "./FeeReceipt";
import { InvoiceStatus } from "./InvoiceStatus";

function entryTitle(entry: FamilyEntryDTO): string {
  if (entry.kind === "discount") return DISCOUNT_LABELS[entry.discountType ?? "discount"];
  if (entry.kind === "late_fee") return "Late fee";
  return `${entry.kind === "refund" ? "Refund" : "Payment"} · ${entry.method ? METHOD_LABELS[entry.method] : ""}`;
}

/** A student's fee invoices, for the student and for their parents. */
export function FinanceInvoices({ url }: { url: string }) {
  const { data: invoices, loading, error, refetch } = useFetch<InvoiceDTO[]>(url, []);
  const [open, setOpen] = useState<{ invoice: InvoiceDTO; entry: FamilyEntryDTO } | null>(null);
  if (open) return <FeeReceipt {...open} onBack={() => setOpen(null)} />;

  const owed = sumRupees(invoices.map((invoice) => invoice.outstanding));
  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <PageHeader title="Student Fees" subtitle="Invoices, payments and receipts" />
      {loading ? (
        <div role="status" className="py-16 flex justify-center text-gray-400"><Loader2 className="animate-spin" size={22} /><span className="sr-only">Loading</span></div>
      ) : error ? (
        <div role="alert" className="rounded-xl border border-red-100 bg-red-50 p-6 text-sm text-red-700 flex justify-between gap-4">
          Could not load the invoices. <button onClick={refetch} className="font-medium underline">Try again</button>
        </div>
      ) : invoices.length === 0 ? (
        <EmptyState icon={<Coins size={28} />} title="No fee invoices yet" subtitle="Invoices appear here once the accounts office issues them." />
      ) : (
        <>
          <div className="rounded-xl border border-gray-200 bg-white p-5 flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm text-gray-600">Total still to pay</p>
            <p className="text-2xl font-bold text-gray-900 tabular-nums">{formatMoney(owed)}</p>
            {owed > 0 && <p className="w-full text-xs text-gray-500">Payments are made at the accounts office.</p>}
          </div>
          {invoices.map((invoice) => (
            <section key={invoice.id} className="rounded-xl border border-gray-200 bg-white p-5 space-y-4">
              <header className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-semibold text-gray-900">{invoice.scheduleName}</h2>
                  <p className="text-xs text-gray-500 mt-0.5">{[invoice.number, invoice.academicYear].filter(Boolean).join(" · ")}</p>
                </div>
                <div className="text-right">
                  <InvoiceStatus invoice={invoice} />
                  {invoice.nextDueDate && <p className="text-xs text-gray-500 mt-1">{invoice.overdue ? "Was due" : "Next due"} {formatCalendarDate(invoice.nextDueDate)}</p>}
                </div>
              </header>
              <dl className="text-sm space-y-1.5">
                {invoice.items.map((item, index) => <Line key={index} label={item.label} value={formatMoney(item.amount)} />)}
                {invoice.lateFees > 0 && <Line label="Late fees" value={formatMoney(invoice.lateFees)} />}
                {invoice.discounts > 0 && <Line label="Discounts and waivers" value={`− ${formatMoney(invoice.discounts)}`} />}
                <Line label="Paid" value={`− ${formatMoney(invoice.paid)}`} />
                <div className="border-t border-gray-100 pt-1.5 font-semibold text-gray-900">
                  {invoice.credit > 0 ? <Line label="Overpaid" value={formatMoney(invoice.credit)} /> : <Line label="Still to pay" value={formatMoney(invoice.outstanding)} />}
                </div>
              </dl>
              {invoice.installments.length > 1 && (
                <div>
                  <h3 className="text-xs font-semibold text-gray-500">Installments</h3>
                  <ul className="mt-1 text-sm text-gray-600 space-y-1">
                    {invoice.installments.map((part, index) => (
                      <li key={index} className="flex justify-between gap-4"><span>{part.label}, due {formatCalendarDate(part.dueDate)}</span><span className="tabular-nums">{formatMoney(part.amount)}</span></li>
                    ))}
                  </ul>
                </div>
              )}
              {invoice.entries.length > 0 && (
                <div>
                  <h3 className="text-xs font-semibold text-gray-500">History</h3>
                  <ul className="mt-1 divide-y divide-gray-100 text-sm">
                    {invoice.entries.map((entry) => (
                      <li key={entry.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-gray-700">{entryTitle(entry)}<span className="block text-xs text-gray-500">{formatCalendarDate(entry.on)}</span></span>
                        <span className="flex items-center gap-3">
                          <span className="tabular-nums font-medium">{formatMoney(entry.amount)}</span>
                          {entry.number && <button onClick={() => setOpen({ invoice, entry })} aria-label={`Open ${entry.number}`} className="text-xs font-medium text-orange-700 hover:underline">{entry.number}</button>}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          ))}
        </>
      )}
    </div>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return <div className="flex justify-between gap-4"><dt>{label}</dt><dd className="tabular-nums">{value}</dd></div>;
}
