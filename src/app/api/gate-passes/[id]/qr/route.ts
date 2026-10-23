import { NextResponse } from "next/server";
import { route } from "@/server/http/route";
import { idParams } from "@/server/http/schemas";
import { passQr } from "@/server/gatePasses/service";

export const dynamic = "force-dynamic";

// GET /api/gate-passes/[id]/qr — the live QR for the student's own approved pass, while it's valid.
// Never cached: each answer is only good for one QR time slice.
export const GET = route({ roles: ["student"], params: idParams }, async ({ auth, params }) =>
  NextResponse.json(await passQr(auth, params.id), { headers: { "Cache-Control": "no-store" } })
);
