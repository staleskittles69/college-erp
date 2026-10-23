import { useFetch } from "@/hooks/useFetch";
import { DEFAULT_DEPARTMENTS } from "@/shared/departments";
import type { DepartmentDTO } from "@/shared/types";

const DEFAULTS: DepartmentDTO[] = DEFAULT_DEPARTMENTS.map((department) => ({ ...department }));

/**
 * The college's departments (Department collection). `branches` is their branch codes ("CSE", …)
 * for branch pickers. Until departments are seeded, the defaults stand in — the same fallback
 * the server uses (server/departments → knownBranches).
 */
export function useDepartments() {
  const { data, loading } = useFetch<DepartmentDTO[]>("/api/departments", []);
  const departments = data.length > 0 ? data : DEFAULTS;
  return { departments, branches: departments.map((department) => department.name), loading };
}
