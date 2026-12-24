import { z } from "zod";
import { route } from "@/server/http/route";
import { objectId } from "@/server/http/schemas";
import { classMarks, saveClassMarks } from "@/server/marks/classMarks";
import { classFields, termField } from "@/server/reportCards/schemas";

export const dynamic = "force-dynamic";

const Exam = z.object({ ...classFields, term: termField, subject: z.string().min(1), examType: z.string().trim().min(1).max(60) });

export const GET = route({ roles: ["teacher"], query: Exam, queryError: "Choose a class, subject, exam and term" }, ({ auth, query }) => classMarks(auth, query));

const Entries = Exam.extend({
  max: z.number().positive().max(1000),
  entries: z.array(z.object({ studentId: objectId("studentId required"), obtained: z.number().min(0).nullable() })).min(1).max(200),
});
export const PUT = route({ roles: ["teacher"], body: Entries, bodyError: "Enter a valid mark for each student, or leave it blank" }, ({ auth, body }) => saveClassMarks(auth, body));
