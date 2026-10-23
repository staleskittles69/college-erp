import { z } from "zod";
import { route } from "@/server/http/route";
import { idParams } from "@/server/http/schemas";
import { Ac, Gender, Sharing } from "@/server/hostel/schemas";
import { deleteRoom, roomWithOccupants, updateRoom } from "@/server/hostel/service";

export const dynamic = "force-dynamic";

// The room plus the students living in it.
export const GET = route({ roles: ["admin"], params: idParams }, ({ params }) => roomWithOccupants(params.id));

const Body = z.object({
  sharing: Sharing.optional(),
  ac: Ac.optional(),
  gender: Gender.optional(),
  active: z.unknown().optional().transform((active) => (active === undefined ? undefined : Boolean(active))),
});

export const PATCH = route({ roles: ["admin"], params: idParams, body: Body }, ({ auth, params, body }) => updateRoom(auth, params.id, body));

export const DELETE = route({ roles: ["admin"], params: idParams }, ({ auth, params }) => deleteRoom(auth, params.id));
