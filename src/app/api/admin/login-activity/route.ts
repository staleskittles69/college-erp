import { z } from "zod";
import { route } from "@/server/http/route";
import { findLoginActivity } from "@/server/audit/repository";
import { logWindow } from "@/server/audit/schemas";

export const dynamic = "force-dynamic";

export const GET = route({ roles: ["admin"], query: z.object({ ...logWindow(50), type: z.string().optional() }) }, ({ query }) =>
  findLoginActivity(query)
);
