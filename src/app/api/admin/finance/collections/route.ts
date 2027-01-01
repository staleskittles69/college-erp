import { route } from "@/server/http/route";
import { collectionReport } from "@/server/finance/reports";
import { collectionQuery } from "@/server/finance/schemas";

export const dynamic = "force-dynamic";

export const GET = route({ roles: ["admin", "accountant"], query: collectionQuery }, ({ query }) => collectionReport(query));
