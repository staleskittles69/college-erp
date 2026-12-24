"use client";

import { FeesView } from "@/components/shared/records/FeesView";

export default function PaymentDuePage() {
  return (
    <FeesView
      url="/api/students/me/fees"
      subtitle="Your hostel and transport fees. Pay at the accounts office."
      emptyText="Book a hostel room or a bus seat and its fee will show up here."
      refundText="You've paid more than your current booking costs."
    />
  );
}
