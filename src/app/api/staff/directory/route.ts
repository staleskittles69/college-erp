import { route } from "@/server/http/route";
import { staffDirectory } from "@/server/teachers/repository";

export const dynamic = "force-dynamic";

// Every admin and teacher except the caller, for the "new conversation" picker. Separate from
// /api/teachers/directory, which is teacher-only and feeds forum @mentions.
export const GET = route({ roles: ["admin", "teacher"] }, ({ auth }) => staffDirectory(auth.userId));
