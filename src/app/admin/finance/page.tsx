"use client";

import { useState } from "react";
import { CollectionsTab } from "@/components/admin/finance/CollectionsTab";
import { InvoicesTab } from "@/components/admin/finance/InvoicesTab";
import { SchedulesTab } from "@/components/admin/finance/SchedulesTab";
import Breadcrumb from "@/components/shared/Breadcrumb";
import { usePortalHome } from "@/hooks/usePortalHome";
import { cn } from "@/lib/utils";

const TABS = [
  { id: "invoices", label: "Invoices", Panel: InvoicesTab },
  { id: "schedules", label: "Fee schedules", Panel: SchedulesTab },
  { id: "collections", label: "Collections", Panel: CollectionsTab },
];

export default function StudentFeesPage() {
  const home = usePortalHome();
  const [tab, setTab] = useState(TABS[0]);
  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <Breadcrumb homeHref={home} items={[{ label: "Student Fees" }]} />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Student Fees</h1>
          <p className="text-sm text-gray-500 mt-1">Bill students and record what they pay. Hostel and transport dues are under Fees.</p>
        </div>
        <div className="flex gap-1 bg-gray-100 rounded-lg p-1">
          {TABS.map((option) => (
            <button key={option.id} onClick={() => setTab(option)} aria-pressed={tab.id === option.id} className={cn("px-3 py-1.5 rounded-md text-sm font-medium", tab.id === option.id ? "bg-white text-orange-600 shadow-sm" : "text-gray-600")}>
              {option.label}
            </button>
          ))}
        </div>
      </div>
      <tab.Panel />
    </div>
  );
}
