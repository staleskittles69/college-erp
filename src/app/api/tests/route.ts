import { z } from "zod";
import { route } from "@/server/http/route";
import { jsonObject } from "@/server/http/schemas";
import { ensure, forbidden, HttpError } from "@/server/http/errors";
import { listTests, scheduleSeries, scheduleTest } from "@/server/tests/service";
import { moduleEnabled } from "@/server/platform/settings";
import { SeriesBody, TestBody } from "@/server/tests/schemas";

export const dynamic = "force-dynamic";

const Query = z.object({
  branch: z.string().optional(),
  semester: z.coerce.number().int().optional(),
  upcoming: z.string().optional().transform((value) => value === "true"),
});

export const GET = route({ query: Query }, ({ auth, query }) => listTests(auth, query));

function parse<T extends z.ZodType>(schema: T, body: unknown): z.output<T> {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Invalid request");
  return parsed.data;
}

// { bulk: [...] } schedules a linked series; anything else is a single test.
export const POST = route({ roles: ["admin", "teacher"], body: jsonObject }, async ({ auth, body }) => {
  // Teachers only set assignments, which come with the classwork module.
  ensure(auth.role === "admin" || (await moduleEnabled("classwork")), forbidden());
  if (Array.isArray(body.bulk)) {
    const series = parse(SeriesBody, body);
    return scheduleSeries(auth, series.seriesLabel, series.testType, series.rows);
  }
  const test = parse(TestBody, body);
  return scheduleTest(auth, test.fields, test.attachment);
});
