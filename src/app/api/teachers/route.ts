import { z } from "zod";
import { route } from "@/server/http/route";
import { listTeachers } from "@/server/teachers/repository";
import { addTeacher } from "@/server/teachers/service";

export const dynamic = "force-dynamic";

export const GET = route({ roles: ["admin"], query: z.object({ department: z.string().optional() }) }, ({ query }) =>
  listTeachers(query.department)
);

const Body = z.object({
  name: z.string().trim().min(1),
  email: z.string().trim().min(1),
  department: z.string().trim().min(1),
  password: z.string().optional(),
});

export const POST = route(
  { roles: ["admin"], body: Body, bodyError: "Missing required fields: name, email, department" },
  ({ auth, body }) => addTeacher(auth, body)
);
