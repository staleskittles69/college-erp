import { route } from "@/server/http/route";
import { csvResponse } from "@/server/finance/csv";
import { exportInvoices } from "@/server/finance/reports";
import { invoiceQuery } from "@/server/finance/schemas";

export const dynamic = "force-dynamic";

// POST, because each download is written to the audit log.
export const POST = route({ roles: ["admin", "accountant"], body: invoiceQuery }, async ({ auth, body }) => csvResponse(await exportInvoices(auth, body), "fee-invoices"));
