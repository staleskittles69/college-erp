import { route } from "@/server/http/route";
import { sectionCountByBranch } from "@/server/departments/repository";

export const dynamic = "force-dynamic";

// { cse: 10, ece: 8, … } — how many sections each branch has.
export const GET = route({ roles: ["admin", "teacher"] }, () => sectionCountByBranch());
