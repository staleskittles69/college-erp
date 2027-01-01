import { route } from "@/server/http/route";
import { idParams } from "@/server/http/schemas";
import { paymentBody } from "@/server/finance/schemas";
import { recordFeePayment } from "@/server/finance/service";

export const dynamic = "force-dynamic";

export const POST = route({ roles: ["admin", "accountant"], params: idParams, body: paymentBody }, ({ auth, params, body }) => recordFeePayment(auth, params.id, body));
