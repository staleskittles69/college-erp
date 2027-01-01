import { route } from "@/server/http/route";
import { idParams } from "@/server/http/schemas";
import { adminInvoice } from "@/server/finance/service";

export const dynamic = "force-dynamic";

export const GET = route({ roles: ["admin", "accountant"], params: idParams }, ({ params }) => adminInvoice(params.id));
