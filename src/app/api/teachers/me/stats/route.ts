import { route } from "@/server/http/route";
import { myStats } from "@/server/teachers/service";

export const dynamic = "force-dynamic";

export const GET = route({ roles: ["teacher"] }, ({ auth }) => myStats(auth.userId));
