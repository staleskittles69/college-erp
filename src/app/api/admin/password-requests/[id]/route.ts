import { NextResponse } from "next/server";
import { route } from "@/server/http/route";
import { idParams } from "@/server/http/schemas";
import { dismissRequest, resetByAdmin } from "@/server/auth/passwordReset";

export const dynamic = "force-dynamic";

// The id is the user's. POST gives them a new one-time password, DELETE takes the request off the list.
export const POST = route({ roles: ["admin"], params: idParams }, async ({ request, auth, params }) =>
  NextResponse.json(await resetByAdmin(request, auth, params.id), { headers: { "Cache-Control": "no-store" } })
);

export const DELETE = route({ roles: ["admin"], params: idParams }, ({ params }) => dismissRequest(params.id));
