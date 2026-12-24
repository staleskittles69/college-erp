"use client";

import { GraduationCap } from "lucide-react";
import { gradeColor, gradeFor } from "@/lib/grades";
import { useFetch } from "@/hooks/useFetch";
import type { RecordViewProps } from "./types";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";

interface MarkRecord {
  id: string;
  subject: string;
  examType: string;
  obtained: number;
  max: number;
  /** Schools only. */
  term?: 1 | 2;
}

export function GradesView({ url, subtitle, emptyText }: RecordViewProps) {
  const { data: marks, loading } = useFetch<MarkRecord[]>(url, []);

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader title="Grades" subtitle={subtitle} />

      {loading ? (
        <div className="rounded-xl border border-gray-200 bg-white shadow-sm p-8 animate-pulse space-y-3">
          {[1, 2, 3].map((skeletonIdx) => (
            <div key={skeletonIdx} className="h-12 bg-gray-100 rounded" />
          ))}
        </div>
      ) : marks.length === 0 ? (
        <EmptyState
          icon={<GraduationCap size={30} />}
          iconClassName="bg-amber-50 text-amber-500"
          title="No grades yet"
          subtitle={emptyText}
        />
      ) : (
        <div className="rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden" data-tour="grades-table">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100">
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Subject</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Exam</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Marks</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Grade</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {marks.map((row) => {
                const grade = gradeFor(row.obtained, row.max);
                const pct = Math.round((row.obtained / row.max) * 100);
                return (
                  <tr key={row.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-6 py-3.5 font-medium text-gray-800">{row.subject}</td>
                    <td className="px-6 py-3.5 text-gray-500 text-xs">{row.examType}{row.term ? `, Term ${row.term}` : ""}</td>
                    <td className="px-6 py-3.5">
                      <span className="text-gray-800 font-medium">{row.obtained}</span>
                      <span className="text-gray-400">/{row.max}</span>
                      <span className="text-gray-400 text-xs ml-1">({pct}%)</span>
                    </td>
                    <td className="px-6 py-3.5">
                      <span className={`px-2.5 py-0.5 rounded text-xs font-semibold ${gradeColor(grade)}`}>
                        {grade}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="px-6 py-3 bg-gray-50 border-t border-gray-100 text-xs text-gray-500">
            {marks.length} record{marks.length !== 1 ? "s" : ""}
          </div>
        </div>
      )}
    </div>
  );
}
