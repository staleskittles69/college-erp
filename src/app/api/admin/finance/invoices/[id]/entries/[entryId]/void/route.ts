import { route } from "@/server/http/route";
import { entryParams, voidBody } from "@/server/finance/schemas";
import { voidEntry } from "@/server/finance/service";

export const dynamic = "force-dynamic";

export const POST = route({ roles: ["admin", "accountant"], params: entryParams, body: voidBody }, ({ auth, params, body }) =>
  voidEntry(auth, params.id, params.entryId, body.reason)
);
