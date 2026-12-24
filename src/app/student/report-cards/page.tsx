"use client";

import { ReportCardsView } from "@/components/shared/records/ReportCardsView";

export default function StudentReportCardsPage() {
  return <ReportCardsView url="/api/students/me/report-cards" subtitle="Your report card for each term." emptyText="Your report card will appear here once the school publishes it." />;
}
