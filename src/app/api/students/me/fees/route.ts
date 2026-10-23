import { route } from "@/server/http/route";
import { myDues } from "@/server/fees/service";

export const dynamic = "force-dynamic";

// The student's hostel and transport dues. Read-only: payment happens at the accounts office.
export const GET = route({ roles: ["student"] }, ({ auth }) => myDues(auth.userId));
