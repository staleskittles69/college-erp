"use client";

import { ChildPage } from "@/components/parent/ChildPage";
import { DiaryView } from "@/components/shared/records/DiaryView";

export default function ParentDiaryPage() {
  return (
    <ChildPage>
      {(child) => (
        <DiaryView
          url={`/api/parents/me/diary?child=${child.id}`}
          subtitle={`Homework and notes for ${child.name}'s class.`}
          emptyText="Homework and notes from teachers will show here."
        />
      )}
    </ChildPage>
  );
}
