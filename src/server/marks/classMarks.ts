import Marks from "@/models/Marks";
import type { JwtPayload } from "@/lib/jwt";
import { currentTerm, fullClassName, type Term } from "@/lib/terms";
import { IS_SCHOOL } from "@/shared/institution";
import { logAudit } from "@/server/audit/log";
import { badRequest, conflict, forbidden, notFound } from "@/server/http/errors";
import { classRoster, type ClassKey } from "@/server/reportCards/repository";
import { NOT_YOUR_CLASS, canTargetClass, findTeacher } from "@/server/teachers/access";
import { subjectNamesFor } from "@/server/teachers/repository";

// Schools: a teacher enters one exam's marks for a whole class they teach.

interface Exam extends ClassKey {
  subject: string;
  examType: string;
  term: Term;
}

async function requireOwnClass(actor: JwtPayload, exam: Exam) {
  if (!IS_SCHOOL) throw notFound("Not available");
  const teacher = await findTeacher(actor.userId);
  if (!teacher || !canTargetClass(teacher.teaching, exam)) throw forbidden(NOT_YOUR_CLASS);
  if (!(await subjectNamesFor(teacher)).includes(exam.subject)) throw forbidden("You can only enter marks for subjects you teach");
}

export async function classMarks(actor: JwtPayload, exam: Exam) {
  await requireOwnClass(actor, exam);
  const { academicYear } = currentTerm();
  const roster = await classRoster(exam, academicYear);
  const marks = await Marks.find({
    studentId: { $in: roster.map((student) => student.id) },
    subject: exam.subject,
    examType: exam.examType,
    academicYear,
    term: exam.term,
  }).lean<{ studentId: unknown; obtained: number; max: number }[]>();
  const byStudent = new Map(marks.map((mark) => [String(mark.studentId), mark.obtained]));
  return {
    max: marks[0]?.max ?? null,
    students: roster.map((student) => ({ ...student, obtained: byStudent.get(student.id) ?? null })),
  };
}

/** Saves the whole class at once. A null mark removes one entered earlier. */
export async function saveClassMarks(actor: JwtPayload, exam: Exam & { max: number; entries: { studentId: string; obtained: number | null }[] }) {
  await requireOwnClass(actor, exam);
  if (exam.entries.some((entry) => entry.obtained !== null && entry.obtained > exam.max)) throw badRequest(`Marks can't be more than ${exam.max}`);
  const { academicYear } = currentTerm();
  const inClass = new Set((await classRoster(exam, academicYear)).map((student) => student.id));
  if (exam.entries.some((entry) => !inClass.has(entry.studentId))) throw conflict("The class list has changed. Reload the page and try again.");

  // Built through the model so ids are cast the same way as everywhere else.
  await Marks.bulkWrite(
    exam.entries.map(({ studentId, obtained }) => {
      const filter = { studentId, subject: exam.subject, examType: exam.examType, academicYear, term: exam.term };
      return obtained === null
        ? { deleteOne: { filter } }
        : { updateOne: { filter, update: { $set: { obtained, max: exam.max } }, upsert: true } };
    }),
  );
  const saved = exam.entries.filter((entry) => entry.obtained !== null).length;
  await logAudit(
    actor,
    "update",
    "Marks",
    `Saved ${exam.examType} marks in ${exam.subject} for ${fullClassName(exam)}, term ${exam.term}: ${saved} students`,
  );
  return { saved };
}
