import { z } from "zod";
import { route } from "@/server/http/route";
import { listSubjects } from "@/server/subjects/repository";
import { addSubject } from "@/server/subjects/service";

export const dynamic = "force-dynamic";

// GET /api/admin/subjects?department=cse
export const GET = route(
  { roles: ["admin"], query: z.object({ department: z.string().min(1) }), queryError: "department is required" },
  ({ query }) => listSubjects(query.department)
);

const Body = z.object({ name: z.string().trim().min(1), department: z.string().trim().min(1) });

export const POST = route({ roles: ["admin"], body: Body, bodyError: "name and department are required" }, ({ auth, body }) =>
  addSubject(auth, body.department, body.name)
);
