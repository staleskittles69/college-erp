import { route } from "@/server/http/route";
import { jsonObject } from "@/server/http/schemas";
import { myLeave, requestLeave } from "@/server/leave/service";

export const dynamic = "force-dynamic";

// GET /api/teachers/leave — my leave requests (with who is covering each class) and the classes I'm covering
export const GET = route({ roles: ["teacher"] }, ({ auth }) => myLeave(auth.userId));

// POST /api/teachers/leave — ask for leave. Checked by validateLeaveInput (lib/leave.ts), which the form shares.
export const POST = route({ roles: ["teacher"], limit: "request", body: jsonObject }, ({ auth, body }) =>
  requestLeave(auth, { fromDate: body.fromDate, toDate: body.toDate, reason: body.reason })
);
