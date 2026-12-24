"use client";

import { ChildPage } from "@/components/parent/ChildPage";
import { ReportCardsView } from "@/components/shared/records/ReportCardsView";

export default function ParentReportCardsPage() {
  return (
    <ChildPage>
      {(child) => (
        <ReportCardsView
          url={`/api/parents/me/report-cards?child=${child.id}`}
          subtitle={`${child.name}'s report card for each term.`}
          emptyText="The report card will appear here once the school publishes it."
        />
      )}
    </ChildPage>
  );
}
