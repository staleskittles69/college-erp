"use client";

import { useState } from "react";
import { NotebookPen } from "lucide-react";
import { DiaryDays, WeekButtons, type DiaryWeek } from "@/components/shared/diary/DiaryDays";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { useFetch } from "@/hooks/useFetch";
import type { RecordViewProps } from "./types";

export function DiaryView({ url, subtitle, emptyText }: RecordViewProps) {
  const [until, setUntil] = useState("");
  const address = until ? `${url}${url.includes("?") ? "&" : "?"}until=${until}` : url;
  const { data: week, loading, error } = useFetch<DiaryWeek | null>(address, null);

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader title="Diary" subtitle={subtitle} />
      {loading ? (
        <div className="h-64 animate-pulse rounded-xl border border-gray-200 bg-white" />
      ) : error || !week ? (
        <p role="alert" className="text-sm text-red-600">The diary couldn&apos;t be loaded. Please refresh the page.</p>
      ) : (
        <>
          <WeekButtons week={week} onChange={setUntil} />
          {week.entries.length === 0 ? (
            <EmptyState icon={<NotebookPen size={30} />} iconClassName="bg-amber-50 text-amber-500" title="Nothing in the diary this week" subtitle={emptyText} />
          ) : (
            <DiaryDays entries={week.entries} />
          )}
        </>
      )}
    </div>
  );
}
