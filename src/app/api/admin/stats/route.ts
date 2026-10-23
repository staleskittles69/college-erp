import { route } from "@/server/http/route";
import { collegeStats } from "@/server/departments/repository";

export const dynamic = "force-dynamic";

export const GET = route({ roles: ["admin"] }, () => collegeStats());
