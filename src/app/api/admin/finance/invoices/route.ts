import { route } from "@/server/http/route";
import { invoicePage } from "@/server/finance/reports";
import { invoiceQuery } from "@/server/finance/schemas";

export const dynamic = "force-dynamic";

export const GET = route({ roles: ["admin", "accountant"], query: invoiceQuery }, ({ query }) => invoicePage(query));
