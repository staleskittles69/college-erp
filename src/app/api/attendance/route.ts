import mongoose from "mongoose";
import { z } from "zod";
import { PERIODS } from "@/lib/academics";
import { isISODate } from "@/lib/leave";
import { route } from "@/server/http/route";
import { jsonObject, objectId } from "@/server/http/schemas";
import { correctRecord, listAttendance, markAttendance } from "@/server/attendance/service";

export const dynamic = "force-dynamic";

const MISSING = "Attendance needs a subject, a date (YYYY-MM-DD) and a student for each entry";
const asStatus = (value: unknown) => (value === "present" ? "present" : "absent") as "present" | "absent";

// Either { studentId, status } for one student or { bulk: [{ studentId, status }] } for a whole class.
// A single record is handled as a list of one, so both go through the same checks.
const MarkBody = jsonObject.transform((body, ctx) => {
    const bulk = Array.isArray(body.bulk);
    const entries = (bulk ? body.bulk : [{ studentId: body.studentId, status: body.status }]) as Array<{ studentId?: unknown; status?: unknown }>;
    const valid =
      typeof body.subject === "string" &&
      body.subject.trim() !== "" &&
      typeof body.date === "string" &&
      isISODate(body.date) &&
      entries.length > 0 &&
      entries.every((entry) => typeof entry?.studentId === "string" && mongoose.Types.ObjectId.isValid(entry.studentId)) &&
      (bulk || Boolean(body.status));
    if (!valid) {
      ctx.addIssue({ code: "custom", message: MISSING });
      return z.NEVER;
    }
    const period = Number(body.period);
    if (!PERIODS.includes(period)) {
      ctx.addIssue({ code: "custom", message: "Pick the period this class was in" });
      return z.NEVER;
    }
    return {
      subject: body.subject as string,
      date: body.date as string,
      period,
      bulk,
      marks: entries.map((entry) => ({ studentId: entry.studentId as string, status: asStatus(entry.status) })),
    };
  });

const CORRECT_MISSING = "Missing required fields: id, status";
const CorrectBody = z.object({
  id: objectId(CORRECT_MISSING),
  status: z.string(CORRECT_MISSING).min(1, CORRECT_MISSING).transform(asStatus),
});

export const GET = route({ query: z.record(z.string(), z.string()) }, ({ auth, query }) => listAttendance(auth, query));

export const POST = route({ roles: ["admin", "teacher"], body: MarkBody }, ({ auth, body }) => markAttendance(auth, body));

// Admin correction of one saved record.
export const PATCH = route({ roles: ["admin"], body: CorrectBody }, ({ auth, body }) => correctRecord(auth, body.id, body.status));
