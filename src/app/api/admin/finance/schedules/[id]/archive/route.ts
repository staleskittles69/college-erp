import { route } from "@/server/http/route";
import { archiveFeeSchedule } from "@/server/finance/service";
import { idParams } from "@/server/http/schemas";

export const dynamic = "force-dynamic";

export const POST = route({ roles: ["admin", "accountant"], params: idParams }, ({ auth, params }) => archiveFeeSchedule(auth, params.id));
