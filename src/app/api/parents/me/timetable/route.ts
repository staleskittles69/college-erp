import { route } from "@/server/http/route";
import { childQuery } from "@/server/http/schemas";
import { requireChild } from "@/server/parents/service";
import { findTimetable } from "@/server/timetable/repository";

export const dynamic = "force-dynamic";

export const GET = route({ roles: ["parent"], query: childQuery }, async ({ auth, query }) => {
  const child = await requireChild(auth.userId, query.child);
  return findTimetable({ branch: child.branch, semester: child.year, section: child.section });
});
