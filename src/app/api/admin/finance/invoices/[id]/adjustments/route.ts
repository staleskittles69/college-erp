import { route } from "@/server/http/route";
import { idParams } from "@/server/http/schemas";
import { adjustmentBody } from "@/server/finance/schemas";
import { addDiscount, addLateFee } from "@/server/finance/service";

export const dynamic = "force-dynamic";

export const POST = route({ roles: ["admin", "accountant"], params: idParams, body: adjustmentBody }, ({ auth, params, body }) =>
  body.kind === "discount" ? addDiscount(auth, params.id, body) : addLateFee(auth, params.id, body)
);
