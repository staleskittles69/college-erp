import DiaryEntry, { type IDiaryEntry } from "@/models/DiaryEntry";
import type { JwtPayload } from "@/lib/jwt";
import { termDates } from "@/lib/terms";
import { collegeDateISO } from "@/lib/utils";
import { academicStartYear } from "@/lib/utils/rollNumber";
import { IS_SCHOOL } from "@/shared/institution";
import { badRequest, forbidden, notFound } from "@/server/http/errors";
import { notifyUsers } from "@/server/notifications/notify";
import { parentIdsByStudent } from "@/server/parents/repository";
import { classRoster, type ClassKey } from "@/server/reportCards/repository";
import { isMentorOf } from "@/server/sectionMentors/repository";
import { NOT_YOUR_CLASS, canTargetClass, findTeacher } from "@/server/teachers/access";
import { subjectNamesFor } from "@/server/teachers/repository";

const DAY = 24 * 60 * 60 * 1000;
const addDays = (iso: string, days: number) => new Date(new Date(iso).getTime() + days * DAY).toISOString().slice(0, 10);

/** The teacher record, if they teach this class or are its class teacher. */
async function requireTeacherOf(actor: JwtPayload, { branch, year, section }: ClassKey) {
  if (!IS_SCHOOL) throw notFound("Not available");
  const cls = { branch, year, section };
  const teacher = await findTeacher(actor.userId);
  if (!teacher || !(canTargetClass(teacher.teaching ?? [], cls) || (await isMentorOf(actor.userId, cls)))) throw forbidden(NOT_YOUR_CLASS);
  return teacher;
}

/** Seven days of one class's diary, ending on `until`. Never goes back past the start of this school year. */
export async function diaryWeek({ branch, year, section }: ClassKey, until?: string) {
  const today = collegeDateISO(new Date());
  const last = until && until < today ? until : today;
  const yearStart = termDates(academicStartYear(), 1).from.toISOString().slice(0, 10);
  const from = [addDays(last, -6), yearStart].sort()[1];
  const entries = await DiaryEntry.find({ branch, year, section, date: { $gte: from, $lte: last } }).sort({ date: -1, createdAt: 1 }).lean<IDiaryEntry[]>();
  return {
    from,
    until: last,
    earlier: from > yearStart ? addDays(from, -1) : null,
    later: last < today ? addDays(last, 7) : null,
    entries: entries.map((entry) => ({
      id: String(entry._id),
      date: entry.date,
      kind: entry.kind,
      subject: entry.subject,
      body: entry.body,
      dueDate: entry.dueDate ?? null,
      teacherName: entry.teacherName,
      teacherUserId: String(entry.teacherUserId),
    })),
  };
}

export async function teacherDiaryWeek(actor: JwtPayload, cls: ClassKey, until?: string) {
  await requireTeacherOf(actor, cls);
  const week = await diaryWeek(cls, until);
  return { ...week, entries: week.entries.map(({ teacherUserId, ...entry }) => ({ ...entry, mine: teacherUserId === actor.userId })) };
}

/** What students and parents get: no staff ids. */
export async function familyDiaryWeek(cls: Partial<ClassKey> | null, until?: string) {
  if (!cls?.branch || !cls.year || !cls.section) throw notFound("No class set for this student");
  const week = await diaryWeek(cls as ClassKey, until);
  return { ...week, entries: week.entries.map(({ teacherUserId: _staffId, ...entry }) => entry) };
}

export async function addDiaryEntry(
  actor: JwtPayload,
  input: ClassKey & { date: string; kind: "homework" | "note"; subject: string; body: string; dueDate?: string },
) {
  const { branch, year, section, date, kind, subject, body } = input;
  const cls = { branch, year, section };
  const teacher = await requireTeacherOf(actor, cls);
  if (subject && !(await subjectNamesFor(teacher)).includes(subject)) throw forbidden("You can only choose subjects you teach");
  const today = collegeDateISO(new Date());
  if (date > today || date < addDays(today, -7)) throw badRequest("Choose today or a day in the last week");
  const dueDate = kind === "homework" ? input.dueDate : undefined;
  if (dueDate && dueDate < date) throw badRequest("The due date can't be before the diary date");

  const entry = await DiaryEntry.create({ ...cls, date, kind, subject, body, dueDate, teacherUserId: actor.userId, teacherName: teacher.name });

  const studentIds = (await classRoster(cls, academicStartYear())).map((student) => student.id);
  const parents = await parentIdsByStudent(studentIds);
  const alert = {
    type: "diary_posted" as const,
    actorUserId: actor.userId,
    actorName: teacher.name,
    title: `${kind === "homework" ? "New homework" : "New diary note"}${subject ? `: ${subject}` : ""}`,
    preview: body.slice(0, 120),
  };
  await notifyUsers({ ...alert, recipientUserIds: studentIds, link: "/student/diary" });
  await notifyUsers({ ...alert, recipientUserIds: [...new Set([...parents.values()].flat())], link: "/parents/diary" });
  return { id: String(entry._id) };
}

export async function removeDiaryEntry(actor: JwtPayload, id: string) {
  const deleted = await DiaryEntry.findOneAndDelete({ _id: id, teacherUserId: actor.userId });
  if (!deleted) throw notFound("Diary entry not found");
  return { success: true };
}
