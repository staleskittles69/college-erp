"use client";

import { TimetableView } from "@/components/shared/records/TimetableView";

export default function TimetablePage() {
  return (
    <TimetableView
      url="/api/timetable"
      subtitle="Your weekly class schedule."
      emptyText="Your schedule will appear once admin sets up your timetable."
    />
  );
}
