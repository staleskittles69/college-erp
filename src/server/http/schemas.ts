import mongoose from "mongoose";
import { z } from "zod";
import { PERIODS } from "@/lib/academics";
import { isISODate } from "@/lib/leave";

// Building blocks for request schemas. Messages here are what the portal shows, so keep them readable.

export const objectId = (message = "Invalid ID") =>
  z.string().refine((value) => mongoose.Types.ObjectId.isValid(value), { error: message });

export const isoDate = (message = "Date must be YYYY-MM-DD") => z.string().refine(isISODate, { error: message });

export const period = (message = "Pick the period this class was in") =>
  z.coerce.number().refine((value) => PERIODS.includes(value), { error: message });

/** A trimmed string; empty after trimming fails with `message`. */
export const requiredText = (message: string, max?: number) => {
  const base = z.string({ error: message }).trim().min(1, { error: message });
  return max ? base.max(max, { error: `Keep it under ${max} characters.` }) : base;
};

/** Optional text that's trimmed, cut to `max`, and turned into "" when missing. */
export const optionalText = (max: number) =>
  z
    .unknown()
    .transform((value) => (typeof value === "string" ? value.trim().slice(0, max) : ""));

export const yearOfStudy = (message = "Year must be 1-4") => z.coerce.number().int().min(1, { error: message }).max(4, { error: message });

/** Route params with a single Mongo id, e.g. /api/notices/[id]. */
export const idParams = z.object({ id: objectId() });

/** Any JSON object, for bodies a route checks by hand (in a .transform) to keep its own messages. */
export const jsonObject = z.record(z.string(), z.unknown());
