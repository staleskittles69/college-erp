import { z } from "zod";
import { route } from "@/server/http/route";
import { idParams, isoDate, objectId } from "@/server/http/schemas";
import { approveLeave, leaveDetail, rejectLeave } from "@/server/leave/service";

export const dynamic = "force-dynamic";

// GET /api/admin/leave/[id] — one request, every class it affects, and (while pending) who could cover each
export const GET = route({ roles: ["admin"], params: idParams }, ({ params }) => leaveDetail(params.id));

const BAD_CHOICE = "One of the substitute choices doesn't match a class in this leave.";
const Body = z.object({
  action: z.enum(["approve", "reject"], { error: "Action must be approve or reject." }),
  adminNote: z.string().nullish().transform((note) => note?.trim().slice(0, 500) ?? ""),
  // Entries without a substitute are classes left uncovered.
  assignments: z
    .array(z.object({ date: z.unknown().optional(), period: z.unknown().optional(), substituteTeacherId: z.unknown().optional() }))
    .optional()
    .transform((entries) => (entries ?? []).filter((entry) => entry.substituteTeacherId))
    .pipe(z.array(z.object({ date: isoDate(BAD_CHOICE), period: z.number(BAD_CHOICE), substituteTeacherId: objectId(BAD_CHOICE) }))),
});

// PATCH { action: "approve", assignments: [{ date, period, substituteTeacherId }], adminNote? }
//    or { action: "reject", adminNote? } (also undoes an approval and drops its substitutes)
export const PATCH = route({ roles: ["admin"], params: idParams, body: Body }, ({ auth, params, body }) =>
  body.action === "reject" ? rejectLeave(auth, params.id, body.adminNote) : approveLeave(auth, params.id, body.assignments, body.adminNote)
);
