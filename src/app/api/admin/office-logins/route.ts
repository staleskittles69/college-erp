import { NextResponse } from "next/server";
import { z } from "zod";
import { route } from "@/server/http/route";
import { requiredText } from "@/server/http/schemas";
import { addOfficeLogin, listOfficeLogins, OFFICE_ROLES } from "@/server/officeLogins/service";

export const dynamic = "force-dynamic";

export const GET = route({ roles: ["admin"] }, ({ auth }) => listOfficeLogins(auth));

const Body = z.object({
  name: requiredText("Enter a name", 100),
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email")),
  role: z.enum(OFFICE_ROLES),
});

export const POST = route({ roles: ["admin"], body: Body }, async ({ auth, body }) =>
  NextResponse.json(await addOfficeLogin(auth, body), { status: 201, headers: { "Cache-Control": "no-store" } })
);
