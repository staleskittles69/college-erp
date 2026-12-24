import { z } from "zod";
import { route } from "@/server/http/route";
import { idParams } from "@/server/http/schemas";
import { admitApplicant } from "@/server/admissions/service";

export const dynamic = "force-dynamic";

export const POST = route(
  { roles: ["admin"], params: idParams, body: z.object({ section: z.string().trim().min(1).max(30) }), bodyError: "Choose a section" },
  ({ auth, params, body }) => admitApplicant(auth, params.id, body.section),
);
