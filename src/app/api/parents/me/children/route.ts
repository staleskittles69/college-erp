import { route } from "@/server/http/route";
import { childrenOf } from "@/server/parents/repository";

export const dynamic = "force-dynamic";

export const GET = route({ roles: ["parent"] }, ({ auth }) => childrenOf(auth.userId));
