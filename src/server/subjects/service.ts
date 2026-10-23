import type { JwtPayload } from "@/lib/auth";
import { logAudit } from "@/server/audit/log";
import { badRequest, notFound } from "@/server/http/errors";
import { createSubject, deleteSubject, findSubject, findSubjectWithTeachers, setTeacherOnSubject, subjectExists, teacherName } from "./repository";

export async function addSubject(actor: JwtPayload, department: string, name: string) {
  if (await subjectExists(department, name)) throw badRequest("This subject already exists in the department");
  const subject = await createSubject(department, name);
  await logAudit(actor, "create", "Subject", `Created subject "${subject.name}" in ${department}`, subject.id);
  return subject;
}

export async function getSubject(id: string) {
  const subject = await findSubjectWithTeachers(id);
  if (!subject) throw notFound("Subject not found");
  return subject;
}

/** Assigns and/or unassigns a teacher; each real change is audited. */
export async function changeSubjectTeachers(actor: JwtPayload, id: string, change: { addTeacherId?: string; removeTeacherId?: string }) {
  const subject = await findSubject(id);
  if (!subject) throw notFound("Subject not found");

  for (const [teacherId, assigned] of [[change.addTeacherId, true], [change.removeTeacherId, false]] as const) {
    if (!teacherId || !(await setTeacherOnSubject(id, teacherId, assigned))) continue;
    const name = (await teacherName(teacherId)) ?? "a teacher";
    const what = assigned ? `Assigned ${name} to` : `Removed ${name} from`;
    await logAudit(actor, "update", "Subject", `${what} "${subject.name}" (${subject.department})`, id);
  }
  return getSubject(id);
}

export async function removeSubject(actor: JwtPayload, id: string) {
  const deleted = await deleteSubject(id);
  if (!deleted) throw notFound("Subject not found");
  await logAudit(actor, "delete", "Subject", `Deleted subject "${deleted.name}" (${deleted.department})`, id);
  return { success: true };
}
