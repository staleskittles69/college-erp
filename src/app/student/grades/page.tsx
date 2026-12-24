"use client";

import { GradesView } from "@/components/shared/records/GradesView";

export default function GradesPage() {
  return (
    <GradesView
      url="/api/students/me/marks"
      subtitle="Your subject-wise marks and performance."
      emptyText="Your marks will appear here once the admin adds them."
    />
  );
}
