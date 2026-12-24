import { ROLES } from "@/lib/authConfig";
import { z } from "zod";
import { route } from "@/server/http/route";
import { bellFor } from "@/server/notifications/repository";

export const dynamic = "force-dynamic";

// ?limit= how many (the bell asks for 1, the full page for 30); ?before= an ISO date, for "Load more".
const Query = z.object({
  limit: z.coerce.number().int().min(1).max(50).optional().catch(undefined),
  before: z.coerce.date().optional().catch(undefined),
});

export const GET = route({ roles: ROLES, query: Query }, ({ auth, query }) => bellFor(auth.userId, query));
