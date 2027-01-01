import { z } from "zod";
import { route } from "@/server/http/route";
import { idParams } from "@/server/http/schemas";
import { setDueStatus } from "@/server/fees/service";

export const dynamic = "force-dynamic";

// { status: "paid" } ticks a due as paid; { status: "pending" } undoes a mistaken tick.
export const PATCH = route(
  { roles: ["admin", "accountant"], params: idParams, body: z.object({ status: z.enum(["paid", "pending"]) }), bodyError: "Invalid status" },
  ({ auth, params, body }) => setDueStatus(auth, params.id, body.status)
);
