import { z } from "zod";
import { route } from "@/server/http/route";
import { listLeaveRequests } from "@/server/leave/service";

export const dynamic = "force-dynamic";

const Query = z.object({ status: z.enum(["pending", "approved", "rejected"]).optional().catch(undefined) });

export const GET = route({ roles: ["admin"], query: Query }, ({ query }) => listLeaveRequests(query.status));
