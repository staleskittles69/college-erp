import { route } from "@/server/http/route";
import { listRequests } from "@/server/auth/passwordReset";

export const dynamic = "force-dynamic";

export const GET = route({ roles: ["admin"] }, () => listRequests());
