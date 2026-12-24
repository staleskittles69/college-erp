import { z } from "zod";
import { ADMISSION_DOCUMENTS } from "@/lib/admissions";
import { route } from "@/server/http/route";
import { idParams } from "@/server/http/schemas";
import { DETAILS_ERROR, applicantDetails } from "@/server/admissions/schemas";
import { removeApplicant, updateApplicant } from "@/server/admissions/service";

export const dynamic = "force-dynamic";

const Changes = z.object({
  // Admitting has its own route, because it also creates the student.
  status: z.enum(["enquiry", "applied", "documents", "offered", "declined"]).optional(),
  documents: z.array(z.enum(ADMISSION_DOCUMENTS)).optional(),
  note: z.string().trim().min(1).max(500).optional(),
  details: applicantDetails.optional(),
});

export const PATCH = route({ roles: ["admin"], params: idParams, body: Changes, bodyError: DETAILS_ERROR }, ({ auth, params, body }) => updateApplicant(auth, params.id, body));
export const DELETE = route({ roles: ["admin"], params: idParams }, ({ auth, params }) => removeApplicant(auth, params.id));
