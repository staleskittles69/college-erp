import { z } from "zod";
import { LOG_RETENTION_DAYS } from "./repository";

/** ?limit= (1-500, default `fallback`) and ?days= (1-90, optional) for the admin log pages. */
export const logWindow = (fallback: number) => ({
  limit: z.coerce.number().int().catch(fallback).default(fallback).transform((limit) => Math.min(Math.max(limit || fallback, 1), 500)),
  days: z.coerce
    .number()
    .int()
    .optional()
    .catch(1)
    .transform((days) => (days === undefined ? undefined : Math.min(Math.max(days || 1, 1), LOG_RETENTION_DAYS))),
});
