import { z } from "zod";
import { route } from "@/server/http/route";
import { idParams } from "@/server/http/schemas";
import { editTeacher, removeTeacher } from "@/server/teachers/service";

export const dynamic = "force-dynamic";

const Teaching = z.array(
  z.object({ branch: z.string().min(1), year: z.coerce.number().int().min(1).max(4), sections: z.array(z.string().min(1)) })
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
