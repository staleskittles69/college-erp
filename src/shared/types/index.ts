// Shapes the API sends to the portal pages. Server serializers return these and pages import them,
// so a field rename shows up as a type error on both sides instead of a blank cell at runtime.

export type { Role } from "@/lib/authConfig";

export interface DepartmentDTO {
  slug: string;
  /** Branch code stored on students and classes, e.g. "CSE". */
  name: string;
  label: string;
  color: string;
  /** Roll-number code, e.g. "MEC" for ME; null on departments created before it existed. */
  rollCode: string | null;
}

/** A student as listed in class lists and search results. `_id` is the student's User id. */
export interface StudentSummary {
  _id: string;
  name: string;
  rollNo: string;
  branch: string;
  year: number;
  section: string;
  /** Login email; included in staff search results. */
  email?: string;
}

export interface TeacherSummary {
  id: string;
  name: string;
  email: string;
  department: string;
}

export interface CurrentUser {
  id: string;
  email: string;
  role: "admin" | "teacher" | "student";
  name: string;
  mustChangePassword: boolean;
  /** When the support visit ends. Only set during one. */
  supportEndsAt?: string;
}
