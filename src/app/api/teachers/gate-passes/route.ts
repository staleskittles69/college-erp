import { z } from "zod";
import { route } from "@/server/http/route";
import { mentorQueue } from "@/server/gatePasses/service";

export const dynamic = "force-dynamic";

// GET /api/teachers/gate-passes?view=pending|history — requests from the sections this teacher mentors.
export const GET = route(
  { roles: ["teacher"], query: z.object({ view: z.enum(["pending", "history"]).catch("pending").default("pending") }) },
  ({ auth, query }) => mentorQueue(auth, query.view)
);
