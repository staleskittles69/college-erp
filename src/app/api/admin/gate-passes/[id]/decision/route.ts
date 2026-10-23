import { route } from "@/server/http/route";
import { idParams } from "@/server/http/schemas";
import { DecisionBody } from "@/server/gatePasses/schemas";
import { adminDecision } from "@/server/gatePasses/service";

export const dynamic = "force-dynamic";

// POST /api/admin/gate-passes/[id]/decision { action: "approve" | "reject", note }
// Final approval. Also works while a request is still waiting for the mentor (recorded as skipping them).
export const POST = route({ roles: ["admin"], params: idParams, body: DecisionBody }, ({ auth, params, body }) =>
  adminDecision(auth, params.id, body.action, body.note)
);
