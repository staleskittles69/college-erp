import { z } from "zod";
import { route } from "@/server/http/route";
import { WRONG_STAGE, classFitsBranch } from "@/server/http/schemas";
import { listNotices, postNotice } from "@/server/notices/service";

export const dynamic = "force-dynamic";

const Query = z.object({
  limit: z.coerce.number().int().min(1).catch(50).default(50).transform((limit) => Math.min(limit, 100)),
  skip: z.coerce.number().int().min(0).catch(0).default(0),
});

export const GET = route({ query: Query }, ({ auth, query }) => listNotices(auth, query));

const MISSING = "Missing required fields: title, body";
const Body = z.object({
  title: z.string().trim().min(1, MISSING),
  body: z.string().trim().min(1, MISSING),
  pinned: z.unknown().optional().transform(Boolean),
  audience: z.enum(["students", "teachers", "both"]).catch("students").default("students"),
  targetBranch: z.string().nullish().transform((branch) => branch || null),
  targetYear: z.union([z.number(), z.string()]).nullish().transform((year) => (year ? Number(year) : null)),
}).refine((body) => classFitsBranch(body.targetBranch, body.targetYear), { error: WRONG_STAGE });

export const POST = route({ roles: ["admin", "teacher"], body: Body }, ({ auth, body }) => postNotice(auth, body));
