import { route } from "@/server/http/route";
import { studentInvoices } from "@/server/finance/service";

export const dynamic = "force-dynamic";
export const GET = route({ roles: ["student"] }, ({ auth }) => studentInvoices(auth.userId));
