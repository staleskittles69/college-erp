import { route } from "@/server/http/route";
import { mySchedule } from "@/server/teachers/service";

export const dynamic = "force-dynamic";

export const GET = route({ roles: ["teacher"] }, ({ auth }) => mySchedule(auth.userId));
