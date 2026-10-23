import type { JwtPayload } from "@/lib/auth";
import { logAudit } from "@/server/audit/log";
import { badRequest, notFound } from "@/server/http/errors";
import type { DepartmentDTO } from "@/shared/types";
import { createDepartment, deleteDepartment, departmentSlugExists } from "./repository";

export async function addDepartment(actor: JwtPayload, input: Omit<DepartmentDTO, "rollCode"> & { rollCode?: string | null }) {
  if (await departmentSlugExists(input.slug)) throw badRequest("Department slug already exists");
  const department = await createDepartment(input);
  await logAudit(actor, "create", "Department", `Created department ${department.name} (${department.slug})`, department.slug);
  return department;
}

export async function removeDepartment(actor: JwtPayload, slug: string) {
  if (!(await deleteDepartment(slug))) throw notFound("Not found");
  await logAudit(actor, "delete", "Department", `Deleted department ${slug}`, slug);
  return { deleted: true };
}
