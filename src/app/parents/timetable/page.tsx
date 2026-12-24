"use client";

import { ChildPage } from "@/components/parent/ChildPage";
import { TimetableView } from "@/components/shared/records/TimetableView";

export default function ParentTimetablePage() {
  return (
    <ChildPage>
      {(child) => (
        <TimetableView
          url={`/api/parents/me/timetable?child=${child.id}`}
          subtitle={`${child.name}'s weekly class schedule.`}
          emptyText="The schedule will appear once the office sets up the timetable."
        />
      )}
    </ChildPage>
  );
}
