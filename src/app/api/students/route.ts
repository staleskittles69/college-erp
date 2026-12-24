import { z } from "zod";
import { YEARS } from "@/lib/academics";
import { route } from "@/server/http/route";
import { WRONG_STAGE, classFitsBranch } from "@/server/http/schemas";
import { listStudents } from "@/server/students/repository";
import { addStudent } from "@/server/students/service";

export const dynamic = "force-dynamic";

const Query = z
  .object({
    branch: z.string().optional(),
    year: z.coerce.number().int().optional(),
    semester: z.coerce.number().int().optional(),
    section: z.string().optional(),
    search: z.string().optional(),
  })
  // Older pages filter by semester; the class is stored as a year.
  .transform(({ semester, ...query }) => ({ ...query, year: query.year ?? (semester ? Math.ceil(semester / 2) : undefined) }));

export const GET = route({ roles: ["admin", "teacher"], query: Query }, ({ query }) => listStudents(query));

const Body = z.object({
  name: z.string().trim().min(1),
  password: z.string().min(1),
  branch: z.string().trim().min(1),
  semester: z.coerce.number().int().min(1).max(YEARS.length * 2),
  section: z.coerce.string().trim().min(1),
}).refine((body) => classFitsBranch(body.branch, Math.ceil(body.semester / 2)), { error: WRONG_STAGE });

export const POST = route(
  { roles: ["admin"], body: Body, bodyError: "Missing required fields: password, name, branch, semester, section" },
  ({ auth, body }) => addStudent(auth, body)
);
