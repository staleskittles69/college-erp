"use client";

import { AttendanceView } from "@/components/shared/records/AttendanceView";

export default function AttendancePage() {
  return (
    <AttendanceView
      url="/api/attendance"
      subtitle="Monitor your attendance records and statistics."
      emptyText="Your records will appear here once marked by the teacher."
    />
  );
}
