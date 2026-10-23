import { z } from "zod";
import { roomRange } from "@/lib/hostelTransport";
import { route } from "@/server/http/route";
import { Ac, Gender, Sharing } from "@/server/hostel/schemas";
import { addRooms, listRooms } from "@/server/hostel/service";

export const dynamic = "force-dynamic";

// All rooms, optionally filtered by ?block= and ?gender=.
export const GET = route(
  { roles: ["admin"], query: z.object({ block: z.string().optional(), gender: Gender.optional().catch(undefined) }) },
  ({ query }) => listRooms({ ...(query.block ? { block: query.block } : {}), ...(query.gender ? { gender: query.gender } : {}) })
);

// Bulk-add rooms: { block, gender, from, to, sharing, ac } creates rooms from..to in that block.
const Body = z
  .object({
    block: z.string("Block is required").trim().toUpperCase().min(1, "Block is required"),
    gender: Gender,
    sharing: Sharing,
    ac: Ac,
    from: z.coerce.string().optional(),
    to: z.coerce.string().optional(),
  })
  .transform(({ from, to, ...room }, ctx) => {
    const numbers = roomRange(String(from ?? "").trim(), String(to ?? from ?? "").trim());
    if (!numbers) {
      ctx.addIssue({ code: "custom", message: "Enter a valid room number range (up to 200 rooms)" });
      return z.NEVER;
    }
    return { ...room, numbers };
  });

export const POST = route({ roles: ["admin"], body: Body }, ({ auth, body }) => addRooms(auth, body));
