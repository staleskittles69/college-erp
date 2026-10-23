import { z } from "zod";
import { route } from "@/server/http/route";
import { listQueries, sendQuery } from "@/server/queries/service";

export const dynamic = "force-dynamic";

const Query = z.object({
  status: z.enum(["open", "resolved", "closed"]).optional().catch(undefined),
  role: z.enum(["student", "teacher"]).optional().catch(undefined),
  box: z.string().optional(),
});

export const GET = route({ query: Query }, ({ auth, query }) => listQueries(auth, query));

const Body = z.object({
  subject: z.string().trim().min(1),
  message: z.string().trim().min(1),
  toTeacherUserId: z.string().nullish().transform((id) => id || undefined),
});

export const POST = route(
  { roles: ["student", "teacher"], limit: "request", body: Body, bodyError: "Subject and message are required" },
  ({ auth, body }) => sendQuery(auth, body)
);
