import { z } from "zod";
import { route } from "@/server/http/route";
import { Ac, Sharing } from "@/server/hostel/schemas";
import { bookHostel, hostelOptions, leaveHostel } from "@/server/hostel/service";

export const dynamic = "force-dynamic";

// Room types with prices and free beds, plus the student's current room.
export const GET = route({ roles: ["student"], query: z.object({ gender: z.string().optional() }) }, ({ auth, query }) =>
  hostelOptions(auth.userId, query.gender ?? null)
);

// Book a bed of the chosen type, or switch type. The room is picked automatically.
export const PUT = route(
  { roles: ["student"], body: z.object({ sharing: Sharing, ac: Ac, gender: z.string().nullish() }), bodyError: "Pick a room type" },
  ({ auth, body }) => bookHostel(auth.userId, body)
);

// Give up the hostel room.
export const DELETE = route({ roles: ["student"] }, ({ auth }) => leaveHostel(auth.userId));
