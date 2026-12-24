import { z } from "zod";

// Query strings and JSON bodies both arrive here, so numbers are coerced.
export const classFields = { branch: z.string().min(1), year: z.coerce.number().int(), section: z.string().min(1) };
export const termField = z.coerce.number().int().min(1).max(2).transform((term) => term as 1 | 2);
export const termFields = { academicYear: z.coerce.number().int().min(2000).max(2100), term: termField };
