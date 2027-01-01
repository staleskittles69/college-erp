import { z } from "zod";
import { route } from "@/server/http/route";
import { listDepartments } from "@/server/departments/repository";
import { addDepartment } from "@/server/departments/service";

export const dynamic = "force-dynamic";

export const GET = route({ roles: ["admin", "teacher", "student", "accountant"] }, () => listDepartments());

const Body = z.object({
  slug: z.string().trim().toLowerCase().min(1),
  name: z.string().trim().min(1),
  label: z.string().trim().min(1),
  color: z.string().trim().min(1),
  rollCode: z.string().trim().toUpperCase().regex(/^[A-Z]{2,4}$/).nullish(),
});

export const POST = route({ roles: ["admin"], body: Body, bodyError: "Missing required fields" }, ({ auth, body }) =>
  addDepartment(auth, body)
);
