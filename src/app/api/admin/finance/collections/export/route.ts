import { route } from "@/server/http/route";
import { csvResponse } from "@/server/finance/csv";
import { exportCollections } from "@/server/finance/reports";
import { collectionQuery } from "@/server/finance/schemas";

export const dynamic = "force-dynamic";

// POST, because each download is written to the audit log.
export const POST = route({ roles: ["admin", "accountant"], body: collectionQuery }, async ({ auth, body }) => csvResponse(await exportCollections(auth, body), "fee-collections"));
