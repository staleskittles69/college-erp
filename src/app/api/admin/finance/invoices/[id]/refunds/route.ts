import { route } from "@/server/http/route";
import { idParams } from "@/server/http/schemas";
import { refundBody } from "@/server/finance/schemas";
import { recordRefund } from "@/server/finance/service";

export const dynamic = "force-dynamic";

export const POST = route({ roles: ["admin", "accountant"], params: idParams, body: refundBody }, ({ auth, params, body }) => recordRefund(auth, params.id, body));
