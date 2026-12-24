"use client";

import { ChildPage } from "@/components/parent/ChildPage";
import { AttendanceView } from "@/components/shared/records/AttendanceView";

export default function ParentAttendancePage() {
  return (
    <ChildPage>
      {(child) => (
        <AttendanceView
          url={`/api/parents/me/attendance?child=${child.id}`}
          subtitle={`${child.name}'s attendance.`}
          emptyText="Records will appear here once a teacher marks attendance."
        />
      )}
    </ChildPage>
  );
}
