"use client";

import { DiaryView } from "@/components/shared/records/DiaryView";

export default function StudentDiaryPage() {
  return <DiaryView url="/api/students/me/diary" subtitle="Homework and notes from your teachers." emptyText="Homework and notes from your teachers will show here." />;
}
