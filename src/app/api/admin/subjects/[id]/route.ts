import { z } from "zod";
import { route } from "@/server/http/route";
import { idParams, objectId } from "@/server/http/schemas";
import { changeSubjectTeachers, getSubject, removeSubject } from "@/server/subjects/service";

export const dynamic = "force-dynamic";

export const GET = route({ roles: ["admin"], params: idParams }, ({ params }) => getSubject(params.id));

const NEED_TEACHER = "A valid addTeacherId or removeTeacherId is required";
const Body = z
  .object({ addTeacherId: objectId(NEED_TEACHER).optional(), removeTeacherId: objectId(NEED_TEACHER).optional() })
  .refine((body) => body.addTeacherId || body.removeTeacherId, { error: NEED_TEACHER });

export const PATCH = route({ roles: ["admin"], params: idParams, body: Body, bodyError: NEED_TEACHER }, ({ auth, params, body }) =>
  changeSubjectTeachers(auth, params.id, body)
);

export const DELETE = route({ roles: ["admin"], params: idParams }, ({ auth, params }) => removeSubject(auth, params.id));
