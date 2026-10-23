import { route } from "@/server/http/route";
import { idParams } from "@/server/http/schemas";
import { deletePass } from "@/server/gatePasses/service";

export const dynamic = "force-dynamic";

// DELETE /api/admin/gate-passes/[id] — remove a pass or request that was entered by mistake
export const DELETE = route({ roles: ["admin"], params: idParams }, ({ auth, params }) => deletePass(auth, params.id));
