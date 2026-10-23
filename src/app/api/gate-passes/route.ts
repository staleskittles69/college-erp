import { NextResponse } from "next/server";
import { validateRequestInput } from "@/lib/gatePass";
import { route } from "@/server/http/route";
import { jsonObject } from "@/server/http/schemas";
import { badRequest } from "@/server/http/errors";
import { myPasses, requestPass } from "@/server/gatePasses/service";

export const dynamic = "force-dynamic";

// GET /api/gate-passes — the student's own requests and passes, and who their mentor is.
export const GET = route({ roles: ["student"] }, ({ auth }) => myPasses(auth.userId));

// POST /api/gate-passes { date, leaveTime, reason } — ask to leave campus. Goes to the section's mentor first.
// Checked by validateRequestInput (lib/gatePass.ts), which the form shares.
export const POST = route({ roles: ["student"], limit: "request", body: jsonObject }, async ({ auth, body }) => {
  const now = new Date();
  const invalid = validateRequestInput({ date: body.date, leaveTime: body.leaveTime, reason: body.reason }, now);
  if (invalid) throw badRequest(invalid);
  const input = { date: body.date as string, leaveTime: body.leaveTime as string, reason: (body.reason as string).trim() };
  return NextResponse.json(await requestPass(auth, input, now), { status: 201 });
});
