"use client";

import { ChildPage } from "@/components/parent/ChildPage";
import { FinanceInvoices } from "@/components/shared/records/FinanceInvoices";

export default function ParentFinancePage() {
  return <ChildPage>{(child) => <FinanceInvoices url={`/api/parents/me/finance?child=${child.id}`} />}</ChildPage>;
}
