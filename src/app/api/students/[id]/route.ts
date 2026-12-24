import { z } from "zod";
import { YEARS } from "@/lib/academics";
import { route } from "@/server/http/route";
import { idParams } from "@/server/http/schemas";
import { editStudent, removeStudent, studentRecord } from "@/server/students/service";

export const dynamic = "force-dynamic";

// [id] is the student's User id.

export const GET = route({ params: idParams }, ({ auth, params }) => studentRecord(auth, params.id));

// Admission-form sections: every field is free text (see models/Student.ts).
const textFields = z.record(z.string(), z.string().max(500).nullable());
const Body = z.object({
  name: z.string().trim().min(1).optional(),
  rollNo: z.string().trim().toUpperCase().min(1).optional(),
  branch: z.string().trim().min(1).optional(),
  semester: z.coerce.number().int().min(1).max(YEARS.length * 2).optional(),
  section: z.coerce.string().trim().min(1).optional(),
  personalDetails: textFields.optional(),
  educationDetails: z.array(textFields.and(z.object({ qualification: z.string().min(1, "Each qualification needs a name") }))).optional(),
  parentDetails: textFields.optional(),
  guardianDetails: textFields.optional(),
  newPassword: z.string().optional(),
});

export const PATCH = route({ roles: ["admin"], params: idParams, body: Body }, ({ request, auth, params, body }) =>
  editStudent(request, auth, params.id, body)
);

// Deletes the student with their attendance, marks, fees and bookings.
export const DELETE = route({ roles: ["admin"], params: idParams }, ({ auth, params }) => removeStudent(auth, params.id));
