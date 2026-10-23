import { route } from "@/server/http/route";
import { idParams } from "@/server/http/schemas";
import { withdrawLeave } from "@/server/leave/service";

export const dynamic = "force-dynamic";

// DELETE /api/teachers/leave/[id] — withdraw one of my own requests that hasn't been decided yet
export const DELETE = route({ roles: ["teacher"], params: idParams }, ({ auth, params }) => withdrawLeave(auth, params.id));
