import { NextResponse } from "next/server";
import { z } from "zod";
import { route } from "@/server/http/route";
import { objectId } from "@/server/http/schemas";
import { findMarksForStudent } from "@/server/marks/repository";
import { addMark, removeMark } from "@/server/marks/service";

export const dynamic = "force-dynamic";

// GET /api/admin/marks?studentId=xxx
export const GET = route(
  { roles: ["admin"], query: z.object({ studentId: objectId("studentId required") }), queryError: "studentId required" },
  ({ query }) => findMarksForStudent(query.studentId)
);

const REQUIRED = "studentId, subject, examType, obtained, max are required";
const MarkBody = z.object({
  studentId: objectId(REQUIRED),
  subject: z.string().min(1),
  examType: z.string().min(1),
  obtained: z.coerce.number().min(0),
  max: z.coerce.number().positive(),
  // Schools only; the current term when left out.
  term: z.union([z.literal(1), z.literal(2)]).optional(),
});

// POST /api/admin/marks
export const POST = route({ roles: ["admin"], body: MarkBody, bodyError: REQUIRED }, async ({ auth, body }) =>
  NextResponse.json(await addMark(auth, body), { status: 201 })
);

// DELETE /api/admin/marks?id=xxx
export const DELETE = route(
  { roles: ["admin"], query: z.object({ id: objectId("id required") }), queryError: "id required" },
  async ({ auth, query }) => {
    await removeMark(auth, query.id);
    return { success: true };
  }
);
