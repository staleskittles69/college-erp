import { z } from "zod";
import { checkRows } from "@/server/import/service";
import { importKind, importRow } from "@/server/import/schemas";
import { route } from "@/server/http/route";
import { MAX_IMPORT_ROWS } from "@/shared/importRows";

export const dynamic = "force-dynamic";

const Body = z.object({ kind: importKind, rows: z.array(importRow).min(1).max(MAX_IMPORT_ROWS) });

/** Looks for problems in a spreadsheet's rows. Saves nothing. */
export const POST = route({ roles: ["admin"], body: Body, bodyError: "That file couldn't be read" }, ({ body }) => checkRows(body.kind, body.rows));
