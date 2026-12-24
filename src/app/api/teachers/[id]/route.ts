import { z } from "zod";
import { route } from "@/server/http/route";
import { WRONG_STAGE, classFitsBranch, idParams, yearOfStudy } from "@/server/http/schemas";
import { editTeacher, removeTeacher } from "@/server/teachers/service";

export const dynamic = "force-dynamic";

const Teaching = z.array(
  z
    .object({ branch: z.string().min(1), year: yearOfStudy(), sections: z.array(z.string().min(1)) })
    .refine((item) => classFitsBranch(item.branch, item.year), { error: WRONG_STAGE })
);

const Body = z.object({
  name: z.string().trim().min(1).optional(),
  department: z.string().trim().min(1).optional(),
  teaching: Teaching.optional(),
  newPassword: z.string().optional(),
});

export const PATCH = route({ roles: ["admin"], params: idParams, body: Body }, ({ request, auth, params, body }) =>
  editTeacher(request, auth, params.id, body)
);

export const DELETE = route({ roles: ["admin"], params: idParams }, ({ auth, params }) => removeTeacher(auth, params.id));
