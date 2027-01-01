import { z } from "zod";
import { route } from "@/server/http/route";
import { sectionsOf } from "@/server/departments/repository";

export const dynamic = "force-dynamic";

const Query = z.object({
  branch: z.string().min(1),
  year: z.coerce.number().int(),
  withCounts: z.string().optional(),
});

// ?withCounts=true → [{ section, count }] for the section cards; otherwise a plain list of names.
export const GET = route(
  { roles: ["admin", "teacher", "accountant"], query: Query, queryError: "branch and year are required" },
  async ({ query }) => {
    const withCounts = query.withCounts === "true";
    const rows = await sectionsOf(query.branch, query.year, withCounts);
    return withCounts ? rows : rows.map((row) => row.section);
  }
);
