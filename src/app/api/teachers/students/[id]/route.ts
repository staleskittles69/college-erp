import { route } from "@/server/http/route";
import { idParams } from "@/server/http/schemas";
import { teacherViewOfStudent } from "@/server/students/service";

export const dynamic = "force-dynamic";

// GET /api/teachers/students/[id] — one student's progress and contact details, for a teacher who
// teaches that student's class. [id] is the student's User id (what the roster links use).
export const GET = route({ roles: ["teacher"], params: idParams }, ({ auth, params }) => teacherViewOfStudent(auth.userId, params.id));
