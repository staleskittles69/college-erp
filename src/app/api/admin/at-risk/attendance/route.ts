import { route } from "@/server/http/route";
import { findLowAttendance } from "@/server/attendance/repository";

export const dynamic = "force-dynamic";

// GET /api/admin/at-risk/attendance — students with overall attendance below the threshold, worst first
export const GET = route({ roles: ["admin"] }, () => findLowAttendance());
