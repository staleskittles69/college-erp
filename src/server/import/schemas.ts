import { z } from "zod";
import { IMPORT_FIELDS } from "@/shared/importRows";

const cell = z.string().trim().max(200).optional();

export const importKind = z.enum(["students", "teachers"]);

export const importRow = z.object({
  key: z.uuid(),
  line: z.number().int().positive(),
  ...(Object.fromEntries(IMPORT_FIELDS.map((field) => [field, cell])) as Record<(typeof IMPORT_FIELDS)[number], typeof cell>),
});
