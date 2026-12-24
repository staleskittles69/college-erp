import type { JwtPayload } from "@/lib/jwt";
import { currentTerm } from "@/lib/terms";
import { IS_SCHOOL } from "@/shared/institution";
import { logAudit } from "@/server/audit/log";
import { conflict } from "@/server/http/errors";
import { createMark, deleteMark } from "./repository";

export async function addMark(
  actor: JwtPayload,
  input: { studentId: string; subject: string; examType: string; obtained: number; max: number; term?: 1 | 2 }
) {
  const { term, ...details } = input;
  const now = currentTerm();
  const mark = await createMark(IS_SCHOOL ? { ...details, academicYear: now.academicYear, term: term ?? now.term } : details).catch((error) => {
    if (error?.code === 11000) throw conflict(`${input.examType} marks in ${input.subject} are already entered for this term. Delete them first to change them.`);
    throw error;
  });
  await logAudit(
    actor,
    "create",
    "Marks",
    `Added ${mark.examType} marks for student ${mark.studentId} in ${mark.subject}: ${mark.obtained}/${mark.max}`,
    mark.id
  );
  return mark;
}

export async function removeMark(actor: JwtPayload, id: string) {
  const deleted = await deleteMark(id);
  if (deleted) {
    await logAudit(actor, "delete", "Marks", `Deleted ${deleted.examType} marks for student ${deleted.studentId} in ${deleted.subject}`, deleted.id);
  }
}
