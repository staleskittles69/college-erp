import { route } from "@/server/http/route";
import { myTeachers } from "@/server/students/service";

export const dynamic = "force-dynamic";

// Teachers of the logged-in student's class, for the "ask a teacher" picker.
export const GET = route({ roles: ["student"] }, ({ auth }) => myTeachers(auth.userId));
