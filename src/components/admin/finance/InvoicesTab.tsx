"use client";

import Link from "next/link";
import { usePortalHome } from "@/hooks/usePortalHome";
import { useEffect, useState } from "react";
import { FileText, Search } from "lucide-react";
import { InvoiceStatus } from "@/components/shared/records/InvoiceStatus";
import { EmptyState } from "@/components/ui/EmptyState";
import { useFetch } from "@/hooks/useFetch";
import { formatCalendarDate } from "@/lib/format/date";
import { formatMoney, type InvoiceFilter, type InvoicePage } from "@/shared/finance";
import { ANY_CLASS, ClassPicker, DownloadButton, ErrorNote, filled, headCell, inputClass, Loading, LoadFailed, Pager, Stat } from "./parts";

const STATUSES: { value: InvoiceFilter; label: string }[] = [
  { value: "unpaid", label: "Nothing paid" },
  { value: "partial", label: "Part paid" },
  { value: "paid", label: "Settled" },
  { value: "overdue", label: "Overdue" },
  { value: "credit", label: "Overpaid" },
];

export function InvoicesTab() {
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [place, setPlace] = useState(ANY_CLASS);
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => { setSearch(typed.trim()); setPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [typed]);

  const filters = filled({ search, status, ...place });
  const url = `/api/admin/finance/invoices?${new URLSearchParams({ ...filters, page: String(page) })}`;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-56">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input aria-label="Search invoices" maxLength={100} value={typed} onChange={(event) => setTyped(event.target.value)} placeholder="Name, roll number, invoice or receipt" className={`${inputClass} pl-9`} />
        </div>
        <select aria-label="Status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} className={`${inputClass} !w-auto`}>
          <option value="">Any status</option>
          {STATUSES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <ClassPicker value={place} onChange={(value) => { setPlace(value); setPage(1); }} />
        <DownloadButton url="/api/admin/finance/invoices/export" filters={filters} fileName="fee-invoices.csv" onError={setError} />
      </div>
      <ErrorNote message={error} />
      {/* Keyed, so a slow answer to old filters can never land under new ones. */}
      <InvoiceTable key={url} url={url} filtered={Object.keys(filters).length > 0} onPage={setPage} />
    </div>
  );
}

function InvoiceTable({ url, filtered, onPage }: { url: string; filtered: boolean; onPage: (page: number) => void }) {
  const home = usePortalHome();
  const { data, loading, error, refetch } = useFetch<InvoicePage | null>(url, null);
  if (loading) return <Loading />;
  if (error || !data) return <LoadFailed onRetry={refetch} />;
  const { totals } = data;
  if (totals.count === 0) {
    return <EmptyState icon={<FileText size={28} />} title={filtered ? "No invoices match" : "No invoices yet"} subtitle={filtered ? "Try different filters." : "Issue a fee schedule to create them."} />;
  }
  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Billed" value={formatMoney(totals.billed)} hint={`${totals.count} invoices, ${formatMoney(totals.lateFees)} late fees added`} />
        <Stat label="Discounts and waivers" value={formatMoney(totals.discounts)} />
        <Stat label="Collected, less refunds" value={formatMoney(totals.collected)} hint={totals.credit > 0 ? `${formatMoney(totals.credit)} of it overpaid` : undefined} />
        <Stat label="Outstanding" value={formatMoney(totals.outstanding)} />
      </div>
      <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b border-gray-100">
            <tr>{["Invoice", "Student", "Fee", "Next due", "Due", "Paid", "Outstanding", "Status"].map((heading) => <th key={heading} scope="col" className={headCell}>{heading}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {data.invoices.map((invoice) => (
              <tr key={invoice.id} className="hover:bg-gray-50">
                <td className="px-4 py-3 whitespace-nowrap"><Link href={`${home}/finance/invoices/${invoice.id}`} className="font-medium text-orange-700 hover:underline">{invoice.number ?? "Not numbered"}</Link></td>
                <td className="px-4 py-3"><span className="font-medium text-gray-900">{invoice.studentName}</span><span className="block text-xs text-gray-500">{[invoice.rollNo, invoice.className].filter(Boolean).join(" · ")}</span></td>
                <td className="px-4 py-3 text-gray-600">{invoice.scheduleName}<span className="block text-xs text-gray-500">{invoice.academicYear}</span></td>
                <td className="px-4 py-3 whitespace-nowrap text-gray-600">{invoice.nextDueDate ? formatCalendarDate(invoice.nextDueDate) : ""}</td>
                <td className="px-4 py-3 tabular-nums">{formatMoney(invoice.due)}</td>
                <td className="px-4 py-3 tabular-nums">{formatMoney(invoice.paid)}</td>
                <td className="px-4 py-3 tabular-nums font-medium">{formatMoney(invoice.outstanding)}</td>
                <td className="px-4 py-3"><InvoiceStatus invoice={invoice} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager page={data.page} pages={data.pages} onPage={onPage} />
    </>
  );
}
