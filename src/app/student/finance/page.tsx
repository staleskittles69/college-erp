import { FinanceInvoices } from "@/components/shared/records/FinanceInvoices";

export default function StudentFinancePage() {
  return <FinanceInvoices url="/api/students/me/finance" />;
}
