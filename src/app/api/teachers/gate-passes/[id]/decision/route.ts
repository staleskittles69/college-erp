import { route } from "@/server/http/route";
import { idParams } from "@/server/http/schemas";
import { badRequest } from "@/server/http/errors";
import { DecisionBody } from "@/server/gatePasses/schemas";
import { mentorDecision } from "@/server/gatePasses/service";

export const dynamic = "force-dynamic";

// POST /api/teachers/gate-passes/[id]/decision { action: "approve" | "reject", parentConfirmed, note }
// The section's mentor approves (after phoning the parent) or rejects. Approved requests go on to the admin.
export const POST = route({ roles: ["teacher"], params: idParams, body: DecisionBody }, ({ auth, params, body }) => {
  if (body.action === "approve" && body.parentConfirmed !== true) throw badRequest("Please confirm you've spoken to the parent or guardian.");
  return mentorDecision(auth, params.id, body.action, body.note);
});
