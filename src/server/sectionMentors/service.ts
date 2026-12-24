import type { JwtPayload } from "@/lib/jwt";
import { YEARS, isClassInBranch, yearLabel } from "@/lib/academics";
import { IS_SCHOOL, TERMS } from "@/shared/institution";
import { logAudit } from "@/server/audit/log";
import { knownBranches } from "@/server/departments/repository";
import { findTeacherById, findTeacherByUserId } from "@/server/teachers/repository";
import { badRequest, notFound } from "@/server/http/errors";
import { SectionKey, clearSectionMentor, findSectionMentor, setSectionMentor } from "./repository";

const SECTION_FORMAT = /^Section \d{1,2}$/;

/** Normalizes and checks a branch / year / section triple; throws "Invalid section" if any part is off. */
export async function parseSection(input: { branch?: unknown; year?: unknown; section?: unknown }): Promise<SectionKey> {
  const branch = typeof input.branch === "string" ? input.branch.toUpperCase() : "";
  const year = Number(input.year);
  const section = typeof input.section === "string" ? input.section.trim() : "";
  const branches = (await knownBranches()).map((department) => department.name);
  if (!branches.includes(branch) || !YEARS.includes(year) || !isClassInBranch(branch, year) || !SECTION_FORMAT.test(section)) throw badRequest("Invalid section");
  return { branch, year, section };
}

export async function getMentor(section: SectionKey) {
  const mentor = await findSectionMentor(section);
  const teacher = mentor ? await findTeacherByUserId(mentor.teacherUserId.toString()) : null;
  return { mentor: mentor ? { teacherId: teacher?._id.toString() ?? null, name: mentor.teacherName } : null };
}

/** Sets (or, with teacherId null, clears) a section's mentor. */
export async function assignMentor(actor: JwtPayload, section: SectionKey, teacherId: string | null) {
  const label = `${section.branch} ${IS_SCHOOL ? yearLabel(section.year) : `Year ${section.year}`} ${section.section}`;
  if (teacherId === null) {
    await clearSectionMentor(section);
    await logAudit(actor, "delete", "SectionMentor", `Removed the ${TERMS.mentor.toLowerCase()} of ${label}`);
    return { mentor: null };
  }
  const teacher = await findTeacherById(teacherId);
  if (!teacher) throw notFound("Teacher not found");
  await setSectionMentor(section, teacher);
  await logAudit(actor, "update", "SectionMentor", `Set ${teacher.name} as ${TERMS.mentor.toLowerCase()} of ${label}`, teacher._id.toString());
  return { mentor: { teacherId: teacher._id.toString(), name: teacher.name } };
}
