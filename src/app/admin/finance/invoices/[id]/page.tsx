import { InvoiceDetail } from "@/components/admin/finance/InvoiceDetail";
import Breadcrumb from "@/components/shared/Breadcrumb";

export default async function FeeInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="print:hidden">
        <Breadcrumb items={[{ label: "Student Fees", href: "/admin/finance" }, { label: "Invoice" }]} />
      </div>
      <InvoiceDetail id={(await params).id} />
    </div>
  );
}
