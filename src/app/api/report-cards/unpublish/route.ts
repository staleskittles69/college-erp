import { z } from "zod";
import { route } from "@/server/http/route";
import { objectId } from "@/server/http/schemas";
import { termFields } from "@/server/reportCards/schemas";
import { unpublishCard } from "@/server/reportCards/service";

export const dynamic = "force-dynamic";

export const POST = route(
  { roles: ["admin"], body: z.object({ studentId: objectId("studentId required"), ...termFields }), bodyError: "Choose a student and term" },
  ({ auth, body }) => unpublishCard(auth, body),
);
