"use client";

import { useState } from "react";
import { FeeReceipt } from "@/components/shared/records/FeeReceipt";
import { InvoiceStatus } from "@/components/shared/records/InvoiceStatus";
import { useFetch } from "@/hooks/useFetch";
import { formatCalendarDate, formatDate } from "@/lib/format/date";
import { cn } from "@/lib/utils";
import { DISCOUNT_LABELS, formatMoney, METHOD_LABELS, type AdminEntryDTO, type EntryKind } from "@/shared/finance";
import { EntryForm, VoidForm, type AdminInvoice } from "./EntryForm";
import { Loading, LoadFailed, plainButton, primaryButton, Stat } from "./parts";

function nameOf(entry: AdminEntryDTO): string {
  if (entry.kind === "discount") return DISCOUNT_LABELS[entry.discountType ?? "discount"];
  if (entry.kind === "late_fee") return "Late fee";
  return `${entry.kind === "refund" ? "Refund" : "Payment"} ${entry.number ?? ""}`;
}

export function InvoiceDetail({ id }: { id: string }) {
  const { data: invoice, loading, error, refetch, setData } = useFetch<AdminInvoice | null>(`/api/admin/finance/invoices/${id}`, null);
  const [adding, setAdding] = useState<EntryKind | null>(null);
  const [voiding, setVoiding] = useState<AdminEntryDTO | null>(null);
  const [receipt, setReceipt] = useState<AdminEntryDTO | null>(null);

  if (loading) return <Loading />;
  if (error || !invoice) return <LoadFailed onRetry={refetch} />;
  if (receipt) return <FeeReceipt invoice={invoice} entry={receipt} voidReason={receipt.voided?.reason} onBack={() => setReceipt(null)} />;

  const saved = (next: AdminInvoice) => { setData(next); setAdding(null); setVoiding(null); };
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{invoice.studentName} <span className="align-middle"><InvoiceStatus invoice={invoice} /></span></h1>
          <p className="text-sm text-gray-500 mt-1">{[invoice.number ?? "Not numbered", invoice.scheduleName, invoice.academicYear, invoice.rollNo, invoice.className].filter(Boolean).join(" · ")}</p>
          <p className="text-sm text-gray-500">Issued {formatDate(invoice.issuedAt)}{invoice.nextDueDate && `, ${invoice.overdue ? "was due" : "next due"} ${formatCalendarDate(invoice.nextDueDate)}`}</p>
        </div>
        {invoice.number && (
          <div className="flex flex-wrap gap-2">
            {invoice.overdue && <button onClick={() => setAdding("late_fee")} className={plainButton}>Add late fee</button>}
            {invoice.due > 0 && <button onClick={() => setAdding("discount")} className={plainButton}>Discount or waive</button>}
            {invoice.credit > 0 && <button onClick={() => setAdding("refund")} className={plainButton}>Record refund</button>}
            {invoice.outstanding > 0 && <button onClick={() => setAdding("payment")} className={primaryButton}>Record payment</button>}
          </div>
        )}
      </header>

      {!invoice.number && <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">This invoice was made before invoices had numbers. It can be viewed, but not changed until the finance upgrade script has been run.</p>}

      <div className="grid sm:grid-cols-3 gap-3">
        <Stat label="Amount due" value={formatMoney(invoice.due)} hint={`${formatMoney(invoice.total)} billed, ${formatMoney(invoice.lateFees)} late fees, ${formatMoney(invoice.discounts)} discounts`} />
        <Stat label="Paid, less refunds" value={formatMoney(invoice.paid)} />
        {invoice.credit > 0 ? <Stat label="Overpaid" value={formatMoney(invoice.credit)} hint="Can be refunded" /> : <Stat label="Outstanding" value={formatMoney(invoice.outstanding)} />}
      </div>

      <div className="grid md:grid-cols-2 gap-3">
        <Amounts title="Fee items" rows={invoice.items.map((item) => [item.label, item.amount])} />
        <Amounts title="Due dates" rows={invoice.installments.map((part) => [`${part.label}, ${formatCalendarDate(part.dueDate)}`, part.amount])} />
      </div>

      <section className="bg-white rounded-xl border border-gray-200">
        <h2 className="px-5 py-3 border-b border-gray-100 font-semibold text-gray-900">History</h2>
        {invoice.entries.length === 0 ? <p className="px-5 py-8 text-sm text-gray-500 text-center">Nothing recorded yet.</p> : (
          <ul className="divide-y divide-gray-100">
            {invoice.entries.map((entry) => (
              <li key={entry.id} className="px-5 py-3 flex flex-wrap items-start justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <p className={cn("font-medium", entry.voided ? "line-through text-gray-500" : "text-gray-900")}>{nameOf(entry)}</p>
                  <p className="text-gray-500">{[formatCalendarDate(entry.on), entry.method && METHOD_LABELS[entry.method], entry.reference, `by ${entry.by}`].filter(Boolean).join(" · ")}</p>
                  {(entry.reason || entry.note) && <p className="text-gray-600 break-words">{entry.reason || entry.note}</p>}
                  {entry.voided && <p className="text-red-700 break-words">Voided by {entry.voided.by} on {formatDate(entry.voided.at)}: {entry.voided.reason}</p>}
                </div>
                <div className="flex items-center gap-3">
                  <span className={cn("font-semibold tabular-nums", !!entry.voided && "line-through text-gray-400")}>{formatMoney(entry.amount)}</span>
                  {entry.number && <button onClick={() => setReceipt(entry)} aria-label={`Open receipt ${entry.number}`} className="text-xs font-medium text-orange-700 hover:underline">Receipt</button>}
                  {!entry.voided && invoice.number && <button onClick={() => setVoiding(entry)} aria-label={`Void ${nameOf(entry)}`} className="text-xs font-medium text-red-700 hover:underline">Void</button>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {adding && <EntryForm invoice={invoice} kind={adding} onClose={() => setAdding(null)} onSaved={saved} />}
      {voiding && <VoidForm invoice={invoice} entry={voiding} name={nameOf(voiding)} onClose={() => setVoiding(null)} onSaved={saved} />}
    </div>
  );
}

function Amounts({ title, rows }: { title: string; rows: [string, number][] }) {
  return (
    <section className="bg-white rounded-xl border border-gray-200 p-5">
      <h2 className="font-semibold text-gray-900 mb-2">{title}</h2>
      <dl className="text-sm text-gray-600 space-y-1">
        {rows.map(([label, amount], index) => <div key={index} className="flex justify-between gap-4"><dt>{label}</dt><dd className="tabular-nums">{formatMoney(amount)}</dd></div>)}
      </dl>
    </section>
  );
}
