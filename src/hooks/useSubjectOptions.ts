import { useDepartments } from "@/hooks/useDepartments";
import { useFetch } from "@/hooks/useFetch";

/**
 * Subject names for a branch, from the Subject collection of that branch's department — the same
 * names attendance permissions and teachers' schedules match on. Admin-only endpoint.
 */
export function useSubjectOptions(branch?: string): string[] {
  const { departments } = useDepartments();
  const slug = branch ? departments.find((department) => department.name === branch)?.slug : undefined;
  const { data } = useFetch<{ name: string }[]>(slug ? `/api/admin/subjects?department=${encodeURIComponent(slug)}` : null, []);
  return slug ? data.map((subject) => subject.name) : [];
}
