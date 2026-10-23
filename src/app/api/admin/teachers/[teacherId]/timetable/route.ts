import { z } from "zod";
import { route } from "@/server/http/route";
import { objectId } from "@/server/http/schemas";
import { notFound } from "@/server/http/errors";
import { findTeacherById } from "@/server/teachers/repository";
import { teacherTimetable } from "@/server/teachers/service";
import { setPeriod } from "@/server/timetable/service";

export const dynamic = "force-dynamic";

const Params = z.object({ teacherId: objectId() });

export const GET = route({ roles: ["admin"], params: Params }, ({ params }) => teacherTimetable(params.teacherId));

const Body = z.object({
  branch: z.string().min(1),
  semester: z.coerce.number().int(),
  section: z.string().min(1),
  dayOfWeek: z.coerce.number().int().min(0).max(6),
  period: z.coerce.number().int().min(1).max(6),
  subject: z.string().optional().transform((value) => value?.trim() ?? ""),
  time: z.string().nullish().transform((value) => value ?? ""),
  room: z.string().nullish().transform((value) => value ?? ""),
});

// Sets (or, with no subject, clears) one period of a class's weekday from the teacher's timetable editor.
export const POST = route(
  { roles: ["admin"], params: Params, body: Body, bodyError: "Missing required fields: branch, semester, section, dayOfWeek, period" },
  async ({ auth, params, body }) => {
    const teacher = await findTeacherById(params.teacherId);
    if (!teacher) throw notFound("Teacher not found");
    const { period, subject, time, room, ...day } = body;
    return setPeriod(auth, teacher.name, day, { period, subject, time, room });
  }
);
