import { route } from "@/server/http/route";
import { teacherDirectory } from "@/server/teachers/repository";

export const dynamic = "force-dynamic";

// Unscoped teacher lookup (name + userId only) for the forum @mention autocomplete — any logged-in
// user may look up any teacher, since any teacher can already join and moderate any forum.
// /api/staff/directory is the separate admin + teacher list for starting a conversation.
export const GET = route({}, () => teacherDirectory());
