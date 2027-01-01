import { z } from "zod";
import { importRows } from "@/server/import/service";
import { importKind, importRow } from "@/server/import/schemas";
import { route } from "@/server/http/route";
import { IMPORT_BATCH } from "@/shared/importRows";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const Body = z.object({
  kind: importKind,
  rows: z.array(importRow.extend({ linkParent: z.boolean().default(false) })).min(1).max(IMPORT_BATCH),
});

export const POST = route({ roles: ["admin"], body: Body, bodyError: "Those rows couldn't be read" }, async ({ auth, body }) => {
  const results = await importRows(auth, body.kind, body.rows);
  // Holds new passwords, so nothing along the way may keep a copy.
  return Response.json(results, { headers: { "Cache-Control": "no-store" } });
});
