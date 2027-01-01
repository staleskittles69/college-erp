"use client";

import Link from "next/link";
import { usePortalHome } from "@/hooks/usePortalHome";
import { useState } from "react";
import { Receipt } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { useFetch } from "@/hooks/useFetch";
import { formatCalendarDate } from "@/lib/format/date";
import { cn, collegeDateISO } from "@/lib/utils";
import { formatMoney, METHOD_LABELS, PAYMENT_METHODS, type CollectionReport } from "@/shared/finance";
import { ANY_CLASS, ClassPicker, DownloadButton, ErrorNote, Field, filled, headCell, inputClass, Loading, LoadFailed, Pager, Stat } from "./parts";

export function CollectionsTab() {
  const today = collegeDateISO();
  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`);
  const [to, setTo] = useState(today);
  const [method, setMethod] = useState("");
  const [place, setPlace] = useState(ANY_CLASS);
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const filters = filled({ from, to, method, ...place });
  const url = `/api/admin/finance/collections?${new URLSearchParams({ ...filters, page: String(page) })}`;
  const wrongWay = !!from && !!to && from > to;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <Field label="From"><input type="date" value={from} onChange={(event) => { setFrom(event.target.value); setPage(1); }} className={inputClass} /></Field>
        <Field label="To"><input type="date" value={to} onChange={(event) => { setTo(event.target.value); setPage(1); }} className={inputClass} /></Field>
        <select aria-label="Method" value={method} onChange={(event) => { setMethod(event.target.value); setPage(1); }} className={`${inputClass} !w-auto`}>
          <option value="">Any method</option>
          {PAYMENT_METHODS.map((option) => <option key={option} value={option}>{METHOD_LABELS[option]}</option>)}
        </select>
        <ClassPicker value={place} onChange={(value) => { setPlace(value); setPage(1); }} />
        {!wrongWay && <DownloadButton url="/api/admin/finance/collections/export" filters={filters} fileName={`fee-collections-${from}-to-${to}.csv`} onError={setError} />}
      </div>
      <ErrorNote message={wrongWay ? "The start date must be before the end date." : error} />
      {!wrongWay && <CollectionTable key={url} url={url} onPage={setPage} />}
    </div>
  );
}

function CollectionTable({ url, onPage }: { url: string; onPage: (page: number) => void }) {
  const home = usePortalHome();
  const { data, loading, error, refetch } = useFetch<CollectionReport | null>(url, null);
  if (loading) return <Loading />;
  if (error || !data) return <LoadFailed onRetry={refetch} />;
  if (data.count === 0) return <EmptyState icon={<Receipt size={28} />} title="Nothing collected in this period" subtitle="Try other dates or filters." />;
  return (
    <>
      <div className="grid sm:grid-cols-3 gap-3">
        <Stat label="Received" value={formatMoney(data.received)} />
        <Stat label="Refunded" value={formatMoney(data.refunded)} />
        <Stat label="Net" value={formatMoney(data.net)} hint="Voided entries are listed but not counted" />
      </div>
      {data.byMethod.length > 0 && (
        <p className="text-sm text-gray-600">
          {data.byMethod.map((row) => `${METHOD_LABELS[row.method]}: ${formatMoney(row.received)}${row.refunded ? ` less ${formatMoney(row.refunded)} refunded` : ""}`).join(" · ")}
        </p>
      )}
      <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b border-gray-100">
            <tr>{["Date", "Number", "Student", "Fee", "Method", "Amount", "Recorded by"].map((heading) => <th key={heading} scope="col" className={headCell}>{heading}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {data.rows.map((row) => (
              <tr key={row.id} className="hover:bg-gray-50">
                <td className="px-4 py-3 whitespace-nowrap">{formatCalendarDate(row.on)}</td>
                <td className="px-4 py-3 whitespace-nowrap">
                  <Link href={`${home}/finance/invoices/${row.invoiceId}`} className="font-medium text-orange-700 hover:underline">{row.number}</Link>
                  <span className="block text-xs text-gray-500">{row.kind === "refund" ? "Refund" : "Payment"}</span>
                </td>
                <td className="px-4 py-3"><span className="font-medium text-gray-900">{row.studentName}</span><span className="block text-xs text-gray-500">{[row.rollNo, row.className].filter(Boolean).join(" · ")}</span></td>
                <td className="px-4 py-3 text-gray-600">{row.scheduleName}</td>
                <td className="px-4 py-3 text-gray-600">{row.method && METHOD_LABELS[row.method]}{row.reference && <span className="block text-xs text-gray-500">{row.reference}</span>}</td>
                <td className="px-4 py-3 tabular-nums font-medium">
                  <span className={cn(!!row.voidReason && "line-through text-gray-400")}>{row.kind === "refund" ? "− " : ""}{formatMoney(row.amount)}</span>
                  {row.voidReason && <span className="block text-xs font-normal text-red-700">Voided: {row.voidReason}</span>}
                </td>
                <td className="px-4 py-3 text-gray-600">{row.by}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager page={data.page} pages={data.pages} onPage={onPage} />
    </>
  );
}
