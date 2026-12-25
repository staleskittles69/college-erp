"use client";

import { AttendanceSummary } from "@/components/student/AttendanceSummary";
import { CGPA } from "@/components/student/CGPA";
import { TodayClasses } from "@/components/student/TodayClasses";
import { UpcomingTests } from "@/components/student/UpcomingTests";
import { NoticeBoard } from "@/components/student/NoticeBoard";
import { PaymentDue } from "@/components/student/PaymentDue";
import { IS_SCHOOL } from "@/shared/institution";
import { useModules } from "@/contexts/ModulesContext";

function SectionHeader({ title }: { title: string }) {
  return (
    <div className="flex items-center gap-3">
      <div className="w-1 h-5 rounded-full bg-orange-600" />
      <h2 className="text-base font-semibold text-gray-800">{title}</h2>
    </div>
  );
}

export default function StudentDashboardPage() {
  const { moduleEnabled, pathEnabled } = useModules();
  return (
    <div className="space-y-8 animate-fade-in">

      {/* Progress cards */}
      <div>
        <SectionHeader title="Your Progress" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mt-4">
          <div className="animate-slide-up" data-tour="attendance-card">
            <AttendanceSummary />
          </div>
          {moduleEnabled("tests") && !IS_SCHOOL && (
            <div className="animate-slide-up-1" data-tour="cgpa-card">
              <CGPA />
            </div>
          )}
          {pathEnabled("/student/fees") && (
            <div className="md:col-span-2 lg:col-span-1 animate-slide-up-2" data-tour="payment-due-card">
              <PaymentDue />
            </div>
          )}
        </div>
        {moduleEnabled("tests") && (
          <div className="mt-6 animate-slide-up-2" data-tour="upcoming-card">
            <UpcomingTests />
          </div>
        )}
      </div>

      {/* Timetable */}
      <div>
        <SectionHeader title="Today's Classes" />
        <div className="mt-4 animate-slide-up" data-tour="today-classes">
          <TodayClasses />
        </div>
      </div>

      {/* Notices */}
      <div>
        <SectionHeader title="Notice Board" />
        <div className="mt-4 animate-slide-up" data-tour="notice-board">
          <NoticeBoard />
        </div>
      </div>

    </div>
  );
}
