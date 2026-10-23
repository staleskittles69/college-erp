import { z } from "zod";
import { route } from "@/server/http/route";
import { ForumCategory, ForumName } from "@/server/forums/schemas";
import { createForum, listForums } from "@/server/forums/service";

export const dynamic = "force-dynamic";

export const GET = route({ query: z.object({ category: ForumCategory.optional().catch(undefined) }) }, ({ query }) =>
  listForums(query.category)
);

const Body = z.object({ name: ForumName, category: ForumCategory.catch("General").default("General") });

// Only students start forums; teachers join them.
export const POST = route({ roles: ["student"], limit: "request", body: Body }, ({ auth, body }) =>
  createForum(auth, body.name, body.category)
);
