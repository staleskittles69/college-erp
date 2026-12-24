"use client";

import { ChildPage } from "@/components/parent/ChildPage";
import { AnnouncementsView } from "@/components/shared/records/AnnouncementsView";
import { say } from "@/shared/institution";

export default function ParentAnnouncementsPage() {
  return (
    <ChildPage>
      {(child) => (
        <AnnouncementsView
          url={`/api/parents/me/notices?child=${child.id}`}
          subtitle={say(`College notices for ${child.name}'s class.`)}
          emptyText="New notices will appear here."
        />
      )}
    </ChildPage>
  );
}
