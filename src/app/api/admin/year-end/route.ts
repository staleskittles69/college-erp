import { z } from "zod";
import { route } from "@/server/http/route";
import { objectId } from "@/server/http/schemas";
import { moveClass, reviewClass } from "@/server/yearEnd/service";

export const dynamic = "force-dynamic";

const ClassFields = {
  branch: z.string().min(1),
  year: z.coerce.number().int(),
  section: z.string().min(1),
};

// GET ?branch=PRIMARY&year=8&section=Section%201: students still to be moved, and where they can go.
export const GET = route({ roles: ["admin"], query: z.object(ClassFields) }, ({ query }) => reviewClass(query));

const Body = z.object({
  ...ClassFields,
  moves: z.array(z.object({ userId: objectId(), outcome: z.string().min(1) })).min(1, "Choose at least one student").max(300),
});

export const POST = route({ roles: ["admin"], body: Body }, ({ auth, body: { moves, ...cls } }) => moveClass(auth, cls, moves));
