import { z } from "zod";
import { addDiaryEntry, removeDiaryEntry, teacherDiaryWeek } from "@/server/diary/service";
import { route } from "@/server/http/route";
import { idParams, isoDate, optionalText } from "@/server/http/schemas";
import { classFields } from "@/server/reportCards/schemas";

export const dynamic = "force-dynamic";

const MISSING = "Choose a class";
export const GET = route({ roles: ["teacher"], query: z.object({ ...classFields, until: isoDate().optional() }), queryError: MISSING }, ({ auth, query: { until, ...cls } }) =>
  teacherDiaryWeek(auth, cls, until),
);

const Entry = z.object({
  ...classFields,
  date: isoDate(),
  kind: z.enum(["homework", "note"]),
  subject: optionalText(100),
  body: z.string().trim().min(1).max(1000),
  dueDate: isoDate().optional(),
});
export const POST = route({ roles: ["teacher"], body: Entry, bodyError: "Choose a class and date, and write up to 1000 characters" }, ({ auth, body }) => addDiaryEntry(auth, body));

export const DELETE = route({ roles: ["teacher"], query: idParams, queryError: "id required" }, ({ auth, query }) => removeDiaryEntry(auth, query.id));
