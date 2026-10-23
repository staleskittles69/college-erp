import { route } from "@/server/http/route";
import { findBacklogs } from "@/server/marks/repository";

export const dynamic = "force-dynamic";

// GET /api/admin/at-risk/backlogs — students ranked by number of failed subjects, descending
export const GET = route({ roles: ["admin"] }, () => findBacklogs());
