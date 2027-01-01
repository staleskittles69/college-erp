import { InvoiceDetail } from "@/components/admin/finance/InvoiceDetail";
import Breadcrumb from "@/components/shared/Breadcrumb";

export default function FeeInvoicePage({ params }: { params: { id: string } }) {
  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="print:hidden">
        <Breadcrumb items={[{ label: "Student Fees", href: "/admin/finance" }, { label: "Invoice" }]} />
      </div>
      <InvoiceDetail id={params.id} />
    </div>
  );
}
