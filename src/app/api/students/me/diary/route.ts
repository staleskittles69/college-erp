import { z } from "zod";
import { familyDiaryWeek } from "@/server/diary/service";
import { route } from "@/server/http/route";
import { isoDate } from "@/server/http/schemas";
import { findUserPlacement } from "@/server/students/repository";

export const dynamic = "force-dynamic";

export const GET = route({ roles: ["student"], query: z.object({ until: isoDate().optional() }) }, async ({ auth, query }) =>
  familyDiaryWeek(await findUserPlacement(auth.userId), query.until),
);
