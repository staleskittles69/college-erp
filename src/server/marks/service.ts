import type { JwtPayload } from "@/lib/auth";
import { logAudit } from "@/server/audit/log";
import { createMark, deleteMark } from "./repository";

export async function addMark(
  actor: JwtPayload,
  input: { studentId: string; subject: string; examType: string; obtained: number; max: number }
) {
  const mark = await createMark(input);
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
