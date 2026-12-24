import { z } from "zod";
import { route } from "@/server/http/route";
import { objectId } from "@/server/http/schemas";
import { listLeavers, restoreLeaver } from "@/server/yearEnd/service";

export const dynamic = "force-dynamic";

// Students marked as left, and bringing one back if it was a mistake.
export const GET = route({ roles: ["admin"] }, () => listLeavers());

export const POST = route({ roles: ["admin"], body: z.object({ userId: objectId() }) }, ({ auth, body }) => restoreLeaver(auth, body.userId));
