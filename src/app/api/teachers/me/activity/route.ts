import { route } from "@/server/http/route";
import { recentActivity } from "@/server/teachers/repository";

export const dynamic = "force-dynamic";

// The teacher's last few audit-log entries, for the dashboard.
export const GET = route({ roles: ["teacher"] }, ({ auth }) => recentActivity(auth.userId));
