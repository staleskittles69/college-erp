import type { JwtPayload } from "@/lib/jwt";
import { yearLabel } from "@/lib/academics";
import { IS_SCHOOL } from "@/shared/institution";
import type { ITimetableSlot } from "@/models/Timetable";
import { logAudit } from "@/server/audit/log";
import { findUserPlacement } from "@/server/students/repository";
import { TimetableDay, findTimetable, findTimetableDay, saveTimetableDay, serializeTimetable } from "./repository";

/** "CSE sem 2" in a college, "PRIMARY Class 5" in a school. */
const classOf = (day: TimetableDay) => `${day.branch} ${IS_SCHOOL ? yearLabel(day.semester) : `sem ${day.semester}`}`;

/** Students always get their own class's week; staff can filter by branch / year / section. */
export async function timetableFor(actor: JwtPayload, query: { branch?: string; semester?: number; section?: string }) {
  if (actor.role === "student") {
    const placement = await findUserPlacement(actor.userId);
    if (placement?.branch && placement.year && placement.section) {
      return findTimetable({ branch: placement.branch, semester: placement.year, section: placement.section });
    }
  }
  const filter: Partial<Omit<TimetableDay, "dayOfWeek">> = {};
  if (query.branch) filter.branch = query.branch;
  if (query.semester != null) filter.semester = query.semester;
  if (query.section) filter.section = query.section;
  return findTimetable(filter);
}

/** Replaces one class's slots for one weekday. */
export async function saveDay(actor: JwtPayload, day: TimetableDay, slots: ITimetableSlot[]) {
  const existed = Boolean(await findTimetableDay(day));
  const row = await saveTimetableDay(day, slots);
  await logAudit(
    actor,
    existed ? "update" : "create",
    "Timetable",
    `${existed ? "Updated" : "Created"} timetable for ${classOf(day)} section ${day.section}, day ${day.dayOfWeek}`,
    row._id.toString()
  );
  return serializeTimetable(row);
}

/** Sets (or, with an empty subject, clears) one period of one class's weekday, from a teacher's page. */
export async function setPeriod(
  actor: JwtPayload,
  teacherName: string,
  day: TimetableDay,
  slot: { period: number; subject: string; time: string; room: string }
) {
  const existing = await findTimetableDay(day);
  const remaining = (existing?.slots ?? []).filter((entry) => entry.period !== slot.period);
  const slots = slot.subject ? [...remaining, slot] : remaining;
  const row = await saveTimetableDay(day, slots);
  await logAudit(
    actor,
    slot.subject ? (existing ? "update" : "create") : "update",
    "Timetable",
    `${slot.subject ? "Set" : "Cleared"} ${classOf(day)} ${day.section} period ${slot.period} (${teacherName})`,
    row._id.toString()
  );
  return serializeTimetable(row);
}
