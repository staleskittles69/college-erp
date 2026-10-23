import { z } from "zod";
import { route } from "@/server/http/route";
import { idParams } from "@/server/http/schemas";
import { updateQueryStatus } from "@/server/queries/service";

export const dynamic = "force-dynamic";

const Body = z
  .object({
    status: z.enum(["open", "resolved", "closed"], { error: "status must be 'open', 'resolved' or 'closed'" }),
    reply: z.string().nullish().transform((reply) => reply?.trim() || undefined),
  })
  .refine((body) => body.status !== "resolved" || body.reply, { error: "A reply is required to mark a query resolved." });

export const PATCH = route({ roles: ["admin", "teacher"], params: idParams, body: Body }, ({ auth, params, body }) =>
  updateQueryStatus(auth, params.id, body.status, body.reply)
);
