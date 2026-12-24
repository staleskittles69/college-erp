import { z } from "zod";
import { route } from "@/server/http/route";
import { classFields, termFields } from "@/server/reportCards/schemas";
import { publishClass } from "@/server/reportCards/service";

export const dynamic = "force-dynamic";

export const POST = route(
  { roles: ["admin"], body: z.object({ ...classFields, ...termFields }), bodyError: "Choose a class, section and term" },
  ({ auth, body }) => publishClass(auth, body),
);
