import { z } from "zod";
import { route } from "@/server/http/route";
import { idParams } from "@/server/http/schemas";
import { AnnualFee, Capacity, Stops } from "@/server/transport/schemas";
import { deleteRoute, routeWithPassengers, updateRoute } from "@/server/transport/service";

export const dynamic = "force-dynamic";

// The route plus everyone booked on it.
export const GET = route({ roles: ["admin"], params: idParams }, ({ params }) => routeWithPassengers(params.id));

const Body = z.object({
  routeNumber: z.coerce.string().trim().min(1, "Route number is required").optional(),
  name: z.coerce.string().trim().min(1, "Route name is required").optional(),
  stops: Stops.optional(),
  annualFee: AnnualFee.optional(),
  capacity: Capacity.optional(),
  active: z.unknown().optional().transform((active) => (active === undefined ? undefined : Boolean(active))),
});

// Edit a route. Fee changes only apply to new bookings; existing students keep the fee they booked at.
export const PATCH = route({ roles: ["admin"], params: idParams, body: Body }, ({ auth, params, body }) => updateRoute(auth, params.id, body));

export const DELETE = route({ roles: ["admin"], params: idParams }, ({ auth, params }) => deleteRoute(auth, params.id));
