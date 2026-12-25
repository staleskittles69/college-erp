"use client";

import { IS_SCHOOL } from "@/shared/institution";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Users, BookOpen, ClipboardList, Bell, CalendarDays, Clock, Inbox } from "lucide-react";
import { PERIOD_TIMES, classLabel, formatPeriodTime, isAttendanceWindowOpen, teacherAttendanceUrl } from "@/lib/academics";
import { timeAgo } from "@/lib/format/date";
import { useModules } from "@/contexts/ModulesContext";

interface TeacherStats {
  studentCount: number;
  sectionCount: number;
  classCount: number;
  pendingAssignments: number;
  openQueries: number;
}

interface ScheduledClass {
  subject: string;
  period: number;
  time: string;
  room: string;
  branch: string;
  year: number;
  section: string;
  attendanceTaken: boolean;
  // "covering" = filling in for a colleague on leave; "on_leave" = my own class while I'm away.
  status: "own" | "covering" | "on_leave";
  coveringFor?: string;
  coveredBy?: string | null;
}

interface ActivityEntry {
  _id: string;
  action: "create" | "update" | "delete";
  entityType: string;
  description: string;
  createdAt: string;
}

const ACTION_COLOR: Record<ActivityEntry["action"], string> = {
  create: "bg-green-50 text-green-600",
  update: "bg-blue-50 text-blue-600",
  delete: "bg-red-50 text-red-600",
};

function SectionHeader({ title }: { title: string }) {
  return (
    <div className="flex items-center gap-3">
      <div className="w-1 h-5 rounded-full bg-orange-600" />
      <h2 className="text-base font-semibold text-gray-800">{title}</h2>
    </div>
  );
}

export default function TeacherDashboardPage() {
  const { moduleEnabled } = useModules();
  const [stats, setStats] = useState<TeacherStats | null>(null);
  const [noticeCount, setNoticeCount] = useState<number | null>(null);
  const [classes, setClasses] = useState<ScheduledClass[] | null>(null);
  const [onLeave, setOnLeave] = useState(false);
  const [activity, setActivity] = useState<ActivityEntry[] | null>(null);
  // Ticks so the "Take attendance" buttons appear and disappear on time without a page refresh.
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    fetch("/api/teachers/me/stats", { credentials: "include" })
      .then((response) => response.ok ? response.json() : null)
      .then((statsData) => { if (statsData) setStats(statsData); })
      .catch(() => {});

    fetch("/api/notices?limit=100", { credentials: "include" })
      .then((response) => response.ok ? response.json() : [])
      .then((data: unknown[]) => setNoticeCount(Array.isArray(data) ? data.length : 0))
      .catch(() => setNoticeCount(0));

    fetch("/api/teachers/me/schedule", { credentials: "include" })
      .then((response) => response.ok ? response.json() : { classes: [] })
      .then((data: { classes: ScheduledClass[]; onLeave?: boolean }) => {
        setClasses(data.classes ?? []);
        setOnLeave(Boolean(data.onLeave));
      })
      .catch(() => setClasses([]));

    fetch("/api/teachers/me/activity", { credentials: "include" })
      .then((response) => response.ok ? response.json() : [])
      .then((data: ActivityEntry[]) => setActivity(Array.isArray(data) ? data : []))
      .catch(() => setActivity([]));
  }, []);

  const statCards = [
    { label: "Total Students",     value: stats ? String(stats.studentCount) : "—",   icon: Users,         color: "bg-orange-50 text-orange-600", tour: "stat-students" },
    { label: "Sections Assigned",  value: stats ? String(stats.sectionCount)  : "—",  icon: BookOpen,      color: "bg-green-50 text-green-600",   tour: "stat-sections" },
    { label: "Pending Assignments", value: stats ? String(stats.pendingAssignments) : "—", icon: ClipboardList, color: "bg-amber-50 text-amber-600", tour: "stat-pending" },
    { label: "Open Queries",       value: stats ? String(stats.openQueries) : "—",    icon: Inbox,         color: "bg-blue-50 text-blue-600",     tour: "stat-queries" },
    { label: "Active Notices",     value: noticeCount !== null ? String(noticeCount) : "—", icon: Bell,    color: "bg-purple-50 text-purple-600", tour: "stat-notices" },
  ].filter((card) =>
    card.tour === "stat-pending" ? moduleEnabled("classwork") : card.tour === "stat-queries" ? moduleEnabled("queries") : true
  );

  return (
    <div className="space-y-8">
      <div>
        <SectionHeader title="Overview" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 mt-4">
          {statCards.map(({ label, value, icon: Icon, color, tour }) => (
            <div key={label} data-tour={tour} className="rounded-xl border border-gray-200 bg-white p-5 flex items-center gap-4 hover:shadow-md transition-shadow">
              <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${color}`}>
                <Icon size={20} />
              </div>
              <div>
                <p className="text-2xl font-bold text-gray-900">{value}</p>
                <p className="text-xs text-gray-500 mt-0.5">{label}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div data-tour="today-classes">
          <SectionHeader title="Today's Classes" />
          {onLeave && (
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              You&apos;re on approved leave today.
            </div>
          )}
          {classes === null ? (
            <div className="mt-4 rounded-xl border border-gray-200 bg-white p-10 min-h-[200px] animate-pulse" />
          ) : classes.length === 0 ? (
            <div className="mt-4 rounded-xl border border-dashed border-gray-300 bg-white p-10 flex flex-col items-center justify-center gap-3 text-center min-h-[200px]">
              <div className="w-12 h-12 rounded-2xl bg-gray-100 flex items-center justify-center">
                <CalendarDays size={22} className="text-gray-400" />
              </div>
              <div>
                <p className="text-sm font-semibold text-gray-500">No classes scheduled</p>
                <p className="text-xs text-gray-400 mt-1">Your timetable for today will appear here.</p>
              </div>
            </div>
          ) : (
            <div className="mt-4 rounded-xl border border-gray-200 bg-white p-4 min-h-[200px] space-y-2">
              {classes.map((cls, idx) => {
                const periodTime = cls.time || PERIOD_TIMES[cls.period] || "";
                // Schools take one daily register from the Attendance page instead.
                const attendanceOpen = !IS_SCHOOL && cls.status !== "on_leave" && isAttendanceWindowOpen(periodTime, now);
                return (
                  <div
                    key={idx}
                    className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-lg px-3 py-2 ${
                      cls.status === "on_leave" ? "bg-gray-100" : "bg-orange-50"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-gray-800">{cls.subject}</p>
                      <p className="text-xs text-gray-500">{IS_SCHOOL ? classLabel(cls.year) : cls.branch} · {cls.section} · Period {cls.period}</p>
                      {cls.status === "covering" && (
                        <p className="mt-1 text-[11px] font-medium text-blue-700">Covering for {cls.coveringFor}</p>
                      )}
                      {cls.status === "on_leave" && (
                        <p className="mt-1 text-[11px] font-medium text-amber-700">
                          On leave · {cls.coveredBy ? `covered by ${cls.coveredBy}` : "no cover arranged"}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-col items-end gap-1.5">
                      <span className="text-xs text-gray-500 text-right">
                        <span className="whitespace-nowrap">{formatPeriodTime(periodTime)}</span>
                        {cls.room ? ` · ${cls.room}` : ""}
                      </span>
                      {attendanceOpen && (cls.attendanceTaken ? (
                        <span className="rounded-full bg-green-100 px-2.5 py-1 text-xs font-medium text-green-700">
                          ✓ Attendance taken
                        </span>
                      ) : (
                        <Link
                          href={teacherAttendanceUrl(cls)}
                          data-tour="take-attendance"
                          className="rounded-lg bg-orange-600 px-3 py-1 text-xs font-medium text-white transition-colors hover:bg-orange-700"
                        >
                          Take attendance
                        </Link>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div data-tour="recent-activity">
          <SectionHeader title="Recent Activity" />
          {activity === null ? (
            <div className="mt-4 rounded-xl border border-gray-200 bg-white p-10 min-h-[200px] animate-pulse" />
          ) : activity.length === 0 ? (
            <div className="mt-4 rounded-xl border border-dashed border-gray-300 bg-white p-10 flex flex-col items-center justify-center gap-3 text-center min-h-[200px]">
              <div className="w-12 h-12 rounded-2xl bg-gray-100 flex items-center justify-center">
                <Clock size={22} className="text-gray-400" />
              </div>
              <div>
                <p className="text-sm font-semibold text-gray-500">No recent activity</p>
                <p className="text-xs text-gray-400 mt-1">Submissions and updates will show here.</p>
              </div>
            </div>
          ) : (
            <div className="mt-4 rounded-xl border border-gray-200 bg-white p-4 min-h-[200px] space-y-2">
              {activity.map((entry) => (
                <div key={entry._id} className="flex items-start gap-3 rounded-lg px-3 py-2">
                  <span className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${ACTION_COLOR[entry.action]}`}>
                    {entry.action}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm text-gray-800 truncate">{entry.description}</p>
                    <p className="text-xs text-gray-400 mt-0.5">{timeAgo(entry.createdAt)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
