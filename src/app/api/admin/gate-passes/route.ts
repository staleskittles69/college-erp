import { NextResponse } from "next/server";
import { z } from "zod";
import { GATE_PASS_REASON_MAX_LENGTH } from "@/lib/gatePass";
import { route } from "@/server/http/route";
import { objectId } from "@/server/http/schemas";
import { adminQueue, issueEmergencyPass, studentHistory } from "@/server/gatePasses/service";

export const dynamic = "force-dynamic";

const Query = z.object({
  view: z.enum(["waiting", "mentor", "today"]).catch("waiting").default("waiting"),
  studentId: objectId().optional(),
});

// GET ?view=waiting|mentor|today — waiting for the admin, still waiting for a mentor, or approved for
//   today; every view also returns both pending counts, for the tab badges.
// GET ?studentId=<User id> — that student's whole history, with counts.
export const GET = route({ roles: ["admin"], query: Query }, ({ query }) =>
  query.studentId ? studentHistory(query.studentId) : adminQueue(query.view)
);

const EmergencyBody = z.object({
  studentId: objectId("Invalid student"),
  reason: z
    .string()
    .nullish()
    .transform((reason) => reason?.trim() ?? "")
    .refine((reason) => reason.length <= GATE_PASS_REASON_MAX_LENGTH, { error: `Reason must be ${GATE_PASS_REASON_MAX_LENGTH} characters or fewer` }),
});

// POST { studentId, reason? } — emergency: an approved pass for right now, without the request or mentor steps.
export const POST = route({ roles: ["admin"], body: EmergencyBody }, async ({ auth, body }) =>
  NextResponse.json(await issueEmergencyPass(auth, body.studentId, body.reason), { status: 201 })
);
