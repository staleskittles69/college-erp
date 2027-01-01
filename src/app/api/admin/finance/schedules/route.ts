import { route } from "@/server/http/route";
import { scheduleBody } from "@/server/finance/schemas";
import { createFeeSchedule, listFeeSchedules } from "@/server/finance/service";

export const dynamic = "force-dynamic";

export const GET = route({ roles: ["admin"] }, () => listFeeSchedules());

export const POST = route({ roles: ["admin"], body: scheduleBody }, ({ auth, body }) => createFeeSchedule(auth, body));
