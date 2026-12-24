"use client";

import { ChildPage } from "@/components/parent/ChildPage";
import { GradesView } from "@/components/shared/records/GradesView";

export default function ParentGradesPage() {
  return (
    <ChildPage>
      {(child) => (
        <GradesView
          url={`/api/parents/me/marks?child=${child.id}`}
          subtitle={`${child.name}'s marks by subject.`}
          emptyText="Marks will appear here once they are entered."
        />
      )}
    </ChildPage>
  );
}
