import { z } from "zod";
import type { IBusStop } from "@/models/BusRoute";
import { validateStops } from "@/lib/hostelTransport";

/** Stops checked by validateStops (lib/hostelTransport.ts), which the admin form shares. */
export const Stops = z.unknown().transform((stops, ctx) => {
  const error = validateStops(stops);
  if (error) {
    ctx.addIssue({ code: "custom", message: error });
    return z.NEVER;
  }
  return stops as IBusStop[];
});

export const AnnualFee = z.number({ error: "Enter a valid yearly fee" }).finite("Enter a valid yearly fee").min(0, "Enter a valid yearly fee");
export const Capacity = z.number({ error: "Seats must be at least 1" }).int("Seats must be at least 1").min(1, "Seats must be at least 1");
