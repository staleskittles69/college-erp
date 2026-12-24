import ReportCard, { type IReportCard, type ReportCardContent } from "@/models/ReportCard";
import type { JwtPayload } from "@/lib/jwt";
import { BACKLOG_FAIL_THRESHOLD_PCT } from "@/lib/academics";
import { schoolGrade } from "@/lib/grades";
import { summarizeMarks } from "@/lib/studentStats";
import { fullClassName, yearName } from "@/lib/terms";
import { IS_SCHOOL } from "@/shared/institution";
import { logAudit } from "@/server/audit/log";
import { conflict, forbidden, notFound } from "@/server/http/errors";
import { notifyUsers } from "@/server/notifications/notify";
import { parentIdsByStudent } from "@/server/parents/repository";
import { findSectionMentor, isMentorOf } from "@/server/sectionMentors/repository";
import { userName } from "@/server/users/repository";
import { type ClassKey, type TermKey, studentsForCards, termAttendance, termMarks } from "./repository";

// Term report cards, for schools: teachers enter marks, the class teacher adds remarks, an admin
// publishes. Until then a card is worked out live; publishing saves a fixed copy.

type Scope = ClassKey & TermKey;
const describe = (scope: Scope) => `${fullClassName(scope)}, term ${scope.term} ${yearName(scope.academicYear)}`;
const keysOf = ({ branch, year, section, academicYear, term }: Scope) => ({ cls: { branch, year, section }, key: { academicYear, term } });

async function requireAccess(actor: JwtPayload, { branch, year, section }: ClassKey) {
  if (!IS_SCHOOL) throw notFound("Not available");
  if (actor.role !== "admin" && !(await isMentorOf(actor.userId, { branch, year, section }))) throw forbidden("Only the class teacher can open this class's report cards");
}

async function loadClass(scope: Scope) {
  const { cls, key } = keysOf(scope);
  const { students, cards } = await studentsForCards(cls, key);
  const ids = students.map((student) => student.id);
  const [marks, attendance, mentor] = await Promise.all([termMarks(ids, key), termAttendance(ids, key), findSectionMentor(cls)]);

  return students.map((student) => {
    const saved: IReportCard | undefined = cards.get(student.id);
    const published = saved?.status === "published";
    const { subjects } = summarizeMarks(marks.get(student.id) ?? []);
    const obtained = subjects.reduce((sum, subject) => sum + subject.obtained, 0);
    const max = subjects.reduce((sum, subject) => sum + subject.max, 0);
    const below = subjects.filter((subject) => (subject.pct ?? 0) < BACKLOG_FAIL_THRESHOLD_PCT).map((subject) => subject.subject);
    const live: ReportCardContent | null =
      subjects.length === 0
        ? null
        : {
            name: student.name,
            rollNo: student.rollNo,
            className: fullClassName(cls),
            classTeacher: mentor?.teacherName ?? "",
            subjects: subjects.map(({ subject, exams, obtained: got, max: outOf, pct }) => ({
              subject,
              exams,
              obtained: got,
              max: outOf,
              pct: pct ?? 0,
              grade: schoolGrade(got, outOf),
            })),
            obtained,
            max,
            pct: Math.round((obtained / max) * 1000) / 10,
            grade: schoolGrade(obtained, max),
            attendance: attendance.get(student.id) ?? { present: 0, total: 0 },
            remarks: saved?.remarks ?? "",
            result: below.length === 0 ? "Passed" : `Needs improvement in ${below.join(", ")}`,
          };
    return {
      studentId: student.id,
      name: student.name,
      rollNo: student.rollNo,
      status: published ? ("published" as const) : ("draft" as const),
      remarks: saved?.remarks ?? "",
      card: published ? (saved?.card ?? null) : live,
    };
  });
}

export async function listClassCards(actor: JwtPayload, scope: Scope) {
  await requireAccess(actor, scope);
  return loadClass(scope);
}

const ALREADY_PUBLISHED = "This report card is published. An admin has to unpublish it before it can change.";
const isDuplicate = (error: unknown) => (error as { code?: number } | null)?.code === 11000;

export async function saveRemarks(actor: JwtPayload, input: Scope & { studentId: string; remarks: string }) {
  await requireAccess(actor, input);
  const { cls, key } = keysOf(input);
  const { students } = await studentsForCards(cls, key);
  if (!students.some((student) => student.id === input.studentId)) throw notFound("Student not found in this class");
  try {
    // A published card doesn't match, so the upsert hits the unique index instead of changing it.
    await ReportCard.updateOne(
      { studentId: input.studentId, ...key, status: "draft" },
      { $set: { remarks: input.remarks, ...cls } },
      { upsert: true },
    );
  } catch (error) {
    if (isDuplicate(error)) throw conflict(ALREADY_PUBLISHED);
    throw error;
  }
  return { success: true };
}

/** Publishes every card in the class that has marks and isn't out yet. */
export async function publishClass(actor: JwtPayload, scope: Scope) {
  await requireAccess(actor, scope);
  const { cls, key } = keysOf(scope);
  const waiting = (await loadClass(scope)).filter((row) => row.status === "draft");
  const published: { studentId: string; name: string }[] = [];
  for (const row of waiting) {
    if (!row.card) continue;
    try {
      await ReportCard.updateOne(
        { studentId: row.studentId, ...key, status: "draft" },
        { $set: { ...cls, status: "published", card: row.card, publishedAt: new Date(), publishedBy: actor.userId } },
        { upsert: true },
      );
      published.push(row);
    } catch (error) {
      // Someone else published it a moment ago.
      if (!isDuplicate(error)) throw error;
    }
  }

  if (published.length > 0) {
    await logAudit(actor, "update", "ReportCard", `Published ${published.length} report cards for ${describe(scope)}`);
    const parents = await parentIdsByStudent(published.map((row) => row.studentId));
    const message = { type: "report_card_published" as const, actorUserId: actor.userId, actorName: await userName(actor.userId, "The office"), preview: `Term ${key.term}, ${yearName(key.academicYear)}` };
    await notifyUsers({ ...message, recipientUserIds: published.map((row) => row.studentId), title: "Your report card is ready", link: "/student/report-cards" });
    await Promise.all(
      published.map((row) =>
        notifyUsers({ ...message, recipientUserIds: parents.get(row.studentId) ?? [], title: `${row.name}'s report card is ready`, link: `/parents/report-cards?child=${row.studentId}` }),
      ),
    );
  }
  return { published: published.length, withoutMarks: waiting.filter((row) => !row.card).map((row) => row.name) };
}

export async function unpublishCard(actor: JwtPayload, input: TermKey & { studentId: string }) {
  if (!IS_SCHOOL) throw notFound("Not available");
  const { studentId, academicYear, term } = input;
  const card = await ReportCard.findOneAndUpdate(
    { studentId, academicYear, term, status: "published" },
    { $set: { status: "draft" }, $unset: { card: 1, publishedAt: 1, publishedBy: 1 } },
  ).lean<IReportCard>();
  if (!card) throw notFound("No published report card found");
  await logAudit(actor, "update", "ReportCard", `Unpublished ${card.card?.name ?? "a student"}'s report card for term ${term} ${yearName(academicYear)}`, String(card._id));
  return { success: true };
}
