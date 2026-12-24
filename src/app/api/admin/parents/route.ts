import { z } from "zod";
import { route } from "@/server/http/route";
import { objectId, requiredText } from "@/server/http/schemas";
import { addParent, listParents, removeParent } from "@/server/parents/service";

export const dynamic = "force-dynamic";

export const GET = route({ roles: ["admin"], query: z.object({ studentId: objectId() }) }, ({ query }) => listParents(query.studentId));

const Body = z.object({
  studentId: objectId(),
  name: requiredText("Enter the parent's name", 100),
  email: z.string().trim().max(200).pipe(z.email("Enter a valid email address")),
  phone: z.string().trim().max(20).default(""),
  linkExisting: z.boolean().default(false),
});

export const POST = route({ roles: ["admin"], body: Body }, ({ auth, body }) => addParent(auth, body));

export const DELETE = route(
  { roles: ["admin"], body: z.object({ studentId: objectId(), parentId: objectId() }) },
  ({ auth, body }) => removeParent(auth, body),
);
