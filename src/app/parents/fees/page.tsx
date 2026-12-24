"use client";

import { ChildPage } from "@/components/parent/ChildPage";
import { FeesView } from "@/components/shared/records/FeesView";

export default function ParentFeesPage() {
  return (
    <ChildPage>
      {(child) => (
        <FeesView
          url={`/api/parents/me/fees?child=${child.id}`}
          subtitle={`${child.name}'s hostel and transport fees. Pay at the accounts office.`}
          emptyText={`Fees will show here if ${child.name} has a hostel room or a bus seat.`}
          refundText={`More has been paid than ${child.name}'s current booking costs.`}
        />
      )}
    </ChildPage>
  );
}
