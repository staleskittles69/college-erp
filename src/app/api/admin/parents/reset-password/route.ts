import { z } from "zod";
import { route } from "@/server/http/route";
import { objectId } from "@/server/http/schemas";
import { resetParentPassword } from "@/server/parents/service";

export const POST = route(
  { roles: ["admin"], body: z.object({ studentId: objectId(), parentId: objectId() }) },
  ({ request, auth, body }) => resetParentPassword(request, auth, body),
);
