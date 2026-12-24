"use client";

import { say } from "@/shared/institution";
import { AnnouncementsView } from "@/components/shared/records/AnnouncementsView";

export default function AnnouncementsPage() {
  return (
    <AnnouncementsView
      url="/api/notices"
      subtitle={say("Stay updated with college notices and announcements.")}
      emptyText={say("College announcements and notices will appear here.")}
    />
  );
}
