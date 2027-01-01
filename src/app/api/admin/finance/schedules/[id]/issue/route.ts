import { route } from "@/server/http/route";
import { issueFeeSchedule } from "@/server/finance/service";
import { idParams } from "@/server/http/schemas";

export const dynamic = "force-dynamic";

export const POST = route({ roles: ["admin"], params: idParams }, ({ auth, params }) => issueFeeSchedule(auth, params.id));
