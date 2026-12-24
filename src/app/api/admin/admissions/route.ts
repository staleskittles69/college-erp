import { route } from "@/server/http/route";
import { DETAILS_ERROR, applicantDetails } from "@/server/admissions/schemas";
import { createApplicant, listApplicants } from "@/server/admissions/service";

export const dynamic = "force-dynamic";

export const GET = route({ roles: ["admin"] }, () => listApplicants());
export const POST = route({ roles: ["admin"], body: applicantDetails, bodyError: DETAILS_ERROR }, ({ auth, body }) => createApplicant(auth, body));
