import { z } from "zod";
import { route } from "@/server/http/route";
import { adminDues } from "@/server/fees/service";

export const dynamic = "force-dynamic";

const Query = z.object({
  status: z.enum(["pending", "paid"]).optional().catch(undefined),
  type: z.enum(["hostel", "transport"]).optional().catch(undefined),
  search: z.string().optional().transform((search) => search?.trim() || undefined),
});

// Dues across all students. ?status=pending|paid, ?type=hostel|transport, ?search=<roll number or name>.
export const GET = route({ roles: ["admin", "accountant"], query: Query }, ({ query }) => adminDues(query));
