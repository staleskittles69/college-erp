"use client";

import { ArrowLeft, Printer } from "lucide-react";
import { formatCalendarDate } from "@/lib/format/date";
import { BRAND } from "@/shared/branding";
import { formatMoney, METHOD_LABELS, type FamilyEntryDTO, type InvoiceDTO } from "@/shared/finance";

/** One payment or refund, laid out to print or save as a PDF from the browser's print window. */
export function FeeReceipt({ invoice, entry, voidReason, onBack }: { invoice: InvoiceDTO<unknown>; entry: FamilyEntryDTO; voidReason?: string; onBack: () => void }) {
  const refund = entry.kind === "refund";
  const lines: [string, string | null][] = [
    ["Date", formatCalendarDate(entry.on)],
    ["Student", invoice.studentName],
    ["Roll number", invoice.rollNo],
    ["Class when billed", invoice.className],
    ["Fee", `${invoice.scheduleName} (${invoice.academicYear})`],
    ["Invoice", invoice.number],
    ["Method", entry.method && METHOD_LABELS[entry.method]],
    ["Reference", entry.reference],
  ];
  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <div className="flex justify-between print:hidden">
        <button onClick={onBack} className="inline-flex items-center gap-2 text-sm text-gray-600 hover:text-gray-900"><ArrowLeft size={16} /> Back</button>
        <button onClick={() => window.print()} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-orange-600 hover:bg-orange-700 text-white"><Printer size={16} /> Print or save as PDF</button>
      </div>
      <article className="rounded-xl border border-gray-200 bg-white p-4 sm:p-8 text-sm text-gray-800 print:rounded-none print:border-0 print:p-0">
        <div className="flex items-center gap-3 pb-4">
          {/* eslint-disable-next-line @next/next/no-img-element -- a plain image is sure to be loaded when printing */}
          <img src={BRAND.logoUrl} alt="" className="h-12 w-12 object-contain shrink-0" />
          <div>
            <p className="text-base font-bold text-gray-900">{BRAND.name}</p>
            {BRAND.address && <p className="text-xs text-gray-500">{BRAND.address}</p>}
          </div>
        </div>
        <header className="flex justify-between gap-4 border-y border-gray-200 py-4">
          <h1 className="text-lg font-bold text-gray-900">{refund ? "Fee refund" : "Fee receipt"}</h1>
          <p className="font-semibold tabular-nums">{entry.number}</p>
        </header>
        {voidReason !== undefined && <p className="mt-4 border-2 border-red-600 text-red-700 font-bold text-center py-2">VOID: this {refund ? "refund" : "receipt"} is not valid</p>}
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
          {lines.map(([label, value]) => value && (
            <div key={label} className="contents"><dt className="text-gray-500">{label}</dt><dd className="text-right">{value}</dd></div>
          ))}
        </dl>
        <p className="mt-6 flex justify-between border-y border-gray-200 py-3 text-base font-bold"><span>{refund ? "Amount refunded" : "Amount received"}</span><span className="tabular-nums">{formatMoney(entry.amount)}</span></p>
        <p className="mt-3 text-xs text-gray-500">Balance on this invoice when this copy was opened: {formatMoney(invoice.outstanding)}</p>
      </article>
    </div>
  );
}
