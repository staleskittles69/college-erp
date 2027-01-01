import Timetable, { ITimetable, ITimetableSlot } from "@/models/Timetable";
import { toIdString } from "@/lib/utils";

// Timetable.semester holds the class *year* (1-4), like Substitution.semester — not a semester number.

export interface TimetableDay {
  branch: string;
  semester: number;
  section: string;
  dayOfWeek: number;
}

export function serializeTimetable(row: Pick<ITimetable, "_id" | "branch" | "semester" | "section" | "dayOfWeek" | "slots">) {
  return {
    _id: toIdString(row._id),
    branch: row.branch,
    semester: row.semester,
    section: row.section,
    dayOfWeek: row.dayOfWeek,
    slots: row.slots,
  };
}

export async function findTimetable(filter: Partial<Omit<TimetableDay, "dayOfWeek">>) {
  const rows = await Timetable.find(filter).sort({ dayOfWeek: 1 }).lean<ITimetable[]>();
  return rows.map(serializeTimetable);
}

export function findTimetableDay(day: TimetableDay) {
  return Timetable.findOne(day).lean<ITimetable>();
}

export async function saveTimetableDay(day: TimetableDay, slots: ITimetableSlot[]) {
  return Timetable.findOneAndUpdate(day, { ...day, slots }, { upsert: true, returnDocument: "after" });
}
