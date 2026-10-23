import { route } from "@/server/http/route";
import { findMarksForStudent } from "@/server/marks/repository";

export const dynamic = "force-dynamic";

// The logged-in student's own marks.
export const GET = route({ roles: ["student"] }, async ({ auth }) =>
  (await findMarksForStudent(auth.userId)).map(({ studentId: _studentId, ...mark }) => mark)
);
