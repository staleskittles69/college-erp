import { z } from "zod";
import { route } from "@/server/http/route";
import { AnnualFee, Capacity, Stops } from "@/server/transport/schemas";
import { createRoute, listRoutes } from "@/server/transport/service";

export const dynamic = "force-dynamic";

export const GET = route({ roles: ["admin"] }, () => listRoutes());

const REQUIRED = "Route number and name are required";
const Body = z.object({
  routeNumber: z.string(REQUIRED).trim().min(1, REQUIRED),
  name: z.string(REQUIRED).trim().min(1, REQUIRED),
  stops: Stops,
  annualFee: AnnualFee,
  capacity: Capacity,
});

export const POST = route({ roles: ["admin"], body: Body }, ({ auth, body }) => createRoute(auth, body));
