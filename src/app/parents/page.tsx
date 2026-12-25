"use client";

import { ReactNode } from "react";
import Link from "next/link";
import { ChildPage } from "@/components/parent/ChildPage";
import { PageHeader } from "@/components/ui/PageHeader";
import type { Child } from "@/contexts/ChildContext";
import { useFetch } from "@/hooks/useFetch";
import { LOW_ATTENDANCE_THRESHOLD_PCT } from "@/lib/academics";
import { formatDate } from "@/lib/format/date";
import { formatRupees } from "@/lib/hostelTransport";
import { IS_SCHOOL } from "@/shared/institution";
import { useModules } from "@/contexts/ModulesContext";

interface AttendanceRecord { status: "present" | "absent" }
interface MarkRecord { id: string; subject: string; examType: string; obtained: number; max: number }
interface NoticeItem { _id: string; title: string; createdAt: string }
interface Fees { dues: unknown[]; totalPending: number }

function Panel({ title, href, tour, loading, error, children }: { title: string; href: string; tour: string; loading: boolean; error: boolean; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-gray-200 bg-white p-5" data-tour={tour}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-gray-800">{title}</h2>
        <Link href={href} className="text-sm font-medium text-orange-700 hover:underline">View all</Link>
      </div>
      {loading ? (
        <div className="h-12 rounded bg-gray-100 animate-pulse" />
      ) : error ? (
        <p className="text-sm text-gray-500">Couldn&apos;t load this. Refresh the page to try again.</p>
      ) : (
        children
      )}
    </section>
  );
}

function ChildOverview({ child }: { child: Child }) {
  const { moduleEnabled, pathEnabled } = useModules();
  const showMarks = moduleEnabled("tests");
  const showFees = pathEnabled("/parents/fees");
  const query = `?child=${child.id}`;
  const attendance = useFetch<AttendanceRecord[]>(`/api/parents/me/attendance${query}`, []);
  const marks = useFetch<MarkRecord[]>(showMarks ? `/api/parents/me/marks${query}` : null, []);
  const fees = useFetch<Fees>(showFees ? `/api/parents/me/fees${query}` : null, { dues: [], totalPending: 0 });
  const notices = useFetch<NoticeItem[]>(`/api/parents/me/notices${query}`, []);

  const total = attendance.data.length;
  const present = attendance.data.filter((record) => record.status === "present").length;
  const pct = total > 0 ? Math.round((present / total) * 100) : null;

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader title={child.name} subtitle="Attendance, marks and notices in one place." />
      <div className="grid gap-4 md:grid-cols-2">
        <Panel title="Attendance" href={`/parents/attendance${query}`} tour="parent-attendance" loading={attendance.loading} error={attendance.error}>
          {pct === null ? (
            <p className="text-sm text-gray-500">No attendance marked yet.</p>
          ) : (
            <>
              <p className={`text-3xl font-bold ${pct < LOW_ATTENDANCE_THRESHOLD_PCT ? "text-red-700" : "text-gray-900"}`}>{pct}%</p>
              <p className="mt-1 text-sm text-gray-500">
                Present for {present} of {total} {IS_SCHOOL ? "days" : "classes"}
                {pct < LOW_ATTENDANCE_THRESHOLD_PCT ? `, below the ${LOW_ATTENDANCE_THRESHOLD_PCT}% needed` : ""}
              </p>
            </>
          )}
        </Panel>
        {showFees && (
          <Panel title="Fees due" href={`/parents/fees${query}`} tour="parent-fees" loading={fees.loading} error={fees.error}>
            <p className="text-3xl font-bold text-gray-900">{formatRupees(fees.data.totalPending)}</p>
            <p className="mt-1 text-sm text-gray-500">{fees.data.totalPending > 0 ? "Hostel and transport. Pay at the accounts office." : "Nothing to pay right now."}</p>
          </Panel>
        )}
        {showMarks && (
          <Panel title="Marks" href={`/parents/grades${query}`} tour="parent-marks" loading={marks.loading} error={marks.error}>
            {marks.data.length === 0 ? (
              <p className="text-sm text-gray-500">No marks entered yet.</p>
            ) : (
              <ul className="divide-y divide-gray-100">
                {marks.data.slice(0, 4).map((mark) => (
                  <li key={mark.id} className="flex justify-between gap-3 py-2 text-sm">
                    <span className="min-w-0 text-gray-800">{mark.subject} <span className="text-gray-500">{mark.examType}</span></span>
                    <span className="flex-shrink-0 font-medium text-gray-900">{mark.obtained}/{mark.max}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        )}
        <Panel title="Announcements" href={`/parents/announcements${query}`} tour="parent-notices" loading={notices.loading} error={notices.error}>
          {notices.data.length === 0 ? (
            <p className="text-sm text-gray-500">No announcements yet.</p>
          ) : (
            <ul className="divide-y divide-gray-100">
              {notices.data.slice(0, 4).map((notice) => (
                <li key={notice._id} className="flex justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0 text-gray-800">{notice.title}</span>
                  <span className="flex-shrink-0 text-gray-500">{formatDate(notice.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}

export default function ParentDashboardPage() {
  return <ChildPage>{(child) => <ChildOverview child={child} />}</ChildPage>;
}
