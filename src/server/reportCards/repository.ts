import Attendance from "@/models/Attendance";
import Marks from "@/models/Marks";
import ReportCard, { type IReportCard } from "@/models/ReportCard";
import User from "@/models/User";
import { termDates, type Term } from "@/lib/terms";
import { rollNumbersFor } from "@/server/students/repository";

export interface ClassKey {
  branch: string;
  year: number;
  section: string;
}
export interface TermKey {
  academicYear: number;
  term: Term;
}
export interface RosterStudent {
  id: string;
  name: string;
  rollNo: string;
}

async function withRollNumbers(filter: Record<string, unknown>): Promise<RosterStudent[]> {
  const users = await User.find(filter).select("name").sort({ name: 1 }).lean<{ _id: unknown; name: string }[]>();
  const ids = users.map((user) => String(user._id));
  const rollNos = await rollNumbersFor(ids);
  return users.map((user, index) => ({ id: ids[index], name: user.name, rollNo: rollNos.get(ids[index]) ?? "" }));
}

/** Who is in this class this school year. Students already moved up for next year are in that class early, so skip them. */
export function classRoster({ branch, year, section }: ClassKey, academicYear: number) {
  return withRollNumbers({ role: "student", branch, year, section, $or: [{ placedFor: { $lte: academicYear } }, { placedFor: null }] });
}

/** The roster plus anyone who already has a card for this class, even if they've moved up or left since. */
export async function studentsForCards(cls: ClassKey, key: TermKey) {
  const { branch, year, section } = cls;
  const cards = await ReportCard.find({ ...key, branch, year, section }).lean<IReportCard[]>();
  const roster = await classRoster(cls, key.academicYear);
  const listed = new Set(roster.map((student) => student.id));
  const others = cards.map((card) => String(card.studentId)).filter((id) => !listed.has(id));
  const students = others.length > 0 ? [...roster, ...(await withRollNumbers({ _id: { $in: others } }))] : roster;
  // A student who changed section mid-year may have their card under the old one.
  const all = await ReportCard.find({ ...key, studentId: { $in: students.map((student) => student.id) } }).lean<IReportCard[]>();
  return { students, cards: new Map(all.map((card) => [String(card.studentId), card])) };
}

export async function termMarks(studentIds: string[], key: TermKey) {
  const marks = await Marks.find({ ...key, studentId: { $in: studentIds } })
    .sort({ createdAt: 1 })
    .select("studentId subject examType obtained max")
    .lean<{ studentId: unknown; subject: string; examType: string; obtained: number; max: number }[]>();
  return groupByStudent(marks);
}

function groupByStudent<T extends { studentId: unknown }>(rows: T[]) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const id = String(row.studentId);
    groups.set(id, [...(groups.get(id) ?? []), row]);
  }
  return groups;
}

export async function termAttendance(studentIds: string[], { academicYear, term }: TermKey) {
  const { from, before } = termDates(academicYear, term);
  const records = await Attendance.find({ studentId: { $in: studentIds }, date: { $gte: from, $lt: before } })
    .select("studentId status")
    .lean<{ studentId: unknown; status: string }[]>();
  return new Map(
    [...groupByStudent(records)].map(([id, days]) => [id, { present: days.filter((day) => day.status === "present").length, total: days.length }]),
  );
}

export async function publishedCards(studentId: string) {
  const cards = await ReportCard.find({ studentId, status: "published" }).sort({ academicYear: -1, term: -1 }).lean<IReportCard[]>();
  return cards.map(({ _id, academicYear, term, card, publishedAt }) => ({ id: String(_id), academicYear, term, card, publishedAt }));
}
