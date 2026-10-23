import { z } from "zod";
import { route } from "@/server/http/route";
import { saveDay, timetableFor } from "@/server/timetable/service";

export const dynamic = "force-dynamic";

const Query = z.object({
  branch: z.string().optional(),
  semester: z.coerce.number().int().optional(),
  section: z.string().optional(),
});

export const GET = route({ query: Query }, ({ auth, query }) => timetableFor(auth, query));

const MISSING = "Missing required fields: branch, semester, section, dayOfWeek, slots";
const Body = z.object({
  branch: z.string().min(1),
  semester: z.coerce.number().int(),
  section: z.string().min(1),
  dayOfWeek: z.coerce.number().int().min(0).max(6),
  slots: z.array(
    z.object({
      subject: z.string().trim().min(1),
      period: z.coerce.number().int().min(1).max(6),
      time: z.string().optional().default(""),
      room: z.string().optional().default(""),
    })
  ),
});

export const POST = route({ roles: ["admin"], body: Body, bodyError: MISSING }, ({ auth, body }) => {
  const { slots, ...day } = body;
  return saveDay(auth, day, slots);
});

export const PUT = POST;
