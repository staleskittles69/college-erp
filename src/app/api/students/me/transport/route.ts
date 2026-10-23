import { z } from "zod";
import { route } from "@/server/http/route";
import { objectId } from "@/server/http/schemas";
import { bookTransport, cancelTransport, transportOptions } from "@/server/transport/service";

export const dynamic = "force-dynamic";

// Routes on offer plus the student's current booking.
export const GET = route({ roles: ["student"] }, ({ auth }) => transportOptions(auth.userId));

// Book a seat, or switch route/stop.
export const PUT = route(
  { roles: ["student"], body: z.object({ routeId: objectId(), stopName: z.string().min(1) }), bodyError: "Pick a route and a stop" },
  ({ auth, body }) => bookTransport(auth.userId, body.routeId, body.stopName)
);

// Cancel transport.
export const DELETE = route({ roles: ["student"] }, ({ auth }) => cancelTransport(auth.userId));
