"use client";

import { useState } from "react";
import { FileText, Printer } from "lucide-react";
import type { ReportCardContent } from "@/models/ReportCard";
import { ReportCard } from "@/components/shared/reportCards/ReportCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { useFetch } from "@/hooks/useFetch";
import { yearName } from "@/lib/terms";
import type { RecordViewProps } from "./types";

interface PublishedCard { id: string; academicYear: number; term: number; card: ReportCardContent }

export function ReportCardsView({ url, subtitle, emptyText }: RecordViewProps) {
  const { data: cards, loading, error } = useFetch<PublishedCard[]>(url, []);
  const [chosen, setChosen] = useState("");
  const shown = cards.find((card) => card.id === chosen) ?? cards[0];

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="print:hidden"><PageHeader title="Report Cards" subtitle={subtitle} /></div>
      {loading ? (
        <div className="h-64 animate-pulse rounded-xl border border-gray-200 bg-white" />
      ) : error ? (
        <p role="alert" className="text-sm text-red-600">Report cards couldn&apos;t be loaded. Please refresh the page.</p>
      ) : !shown ? (
        <EmptyState icon={<FileText size={30} />} iconClassName="bg-amber-50 text-amber-500" title="No report cards yet" subtitle={emptyText} />
      ) : (
        <>
          <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
            <label className="text-xs font-medium text-gray-600">
              Term
              <select value={shown.id} onChange={(event) => setChosen(event.target.value)} className="mt-1 block rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500">
                {cards.map((card) => <option key={card.id} value={card.id}>Term {card.term}, {yearName(card.academicYear)}</option>)}
              </select>
            </label>
            <button onClick={() => window.print()} className="flex items-center gap-2 rounded-lg bg-orange-600 px-4 py-2 text-sm font-medium text-white hover:bg-orange-700">
              <Printer size={16} /> Print or save as PDF
            </button>
          </div>
          <ReportCard card={shown.card} academicYear={shown.academicYear} term={shown.term} />
        </>
      )}
    </div>
  );
}
