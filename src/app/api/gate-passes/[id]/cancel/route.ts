import { route } from "@/server/http/route";
import { idParams } from "@/server/http/schemas";
import { cancelPass } from "@/server/gatePasses/service";

export const dynamic = "force-dynamic";

// POST /api/gate-passes/[id]/cancel — the student withdraws their own request or pass (until its day is over).
export const POST = route({ roles: ["student"], params: idParams }, ({ auth, params }) => cancelPass(auth, params.id));
