import { familyDiaryWeek } from "@/server/diary/service";
import { route } from "@/server/http/route";
import { childQuery, isoDate } from "@/server/http/schemas";
import { requireChild } from "@/server/parents/service";

export const dynamic = "force-dynamic";

export const GET = route({ roles: ["parent"], query: childQuery.extend({ until: isoDate().optional() }) }, async ({ auth, query }) =>
  familyDiaryWeek(await requireChild(auth.userId, query.child), query.until),
);
