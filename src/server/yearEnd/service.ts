import type { JwtPayload } from "@/lib/jwt";
import type { IUser } from "@/models/User";
import User from "@/models/User";
import Student from "@/models/Student";
import { YEARS, isClassInBranch, yearLabel } from "@/lib/academics";
import { collegeDateISO } from "@/lib/utils";
import { SCHOOL_STAGES } from "@/shared/departments";
import { IS_SCHOOL } from "@/shared/institution";
import { logAudit } from "@/server/audit/log";
import { refuseIfDemoEmail } from "@/server/auth/demo";
import { endAllSessions } from "@/server/auth/sessions";
import { badRequest, conflict, notFound } from "@/server/http/errors";
import { nextSectionSerial, rollNumbersFor } from "@/server/students/repository";

// Year end, for schools: every student in a class moves up, stays back or (after the last class)
// leaves. Each student's `placedFor` records which academic year their class is for, so running
// this twice never moves anyone twice.

export const STAY = "stay";
export const LEFT = "left";
const LAST_CLASS = YEARS[YEARS.length - 1];

export interface ClassKey {
  branch: string;
  year: number;
  section: string;
}

type ClassStudent = Pick<IUser, "_id" | "name" | "email" | "placedFor">;

/** The academic year being prepared: this calendar year's, or next year's once October starts. */
export function targetYear(today: Date = new Date()): number {
  const [year, month] = collegeDateISO(today).split("-").map(Number);
  return month >= 10 ? year + 1 : year;
}

const yearName = (start: number) => `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
const waitingFor = (target: number) => ({ role: "student", $or: [{ placedFor: { $lt: target } }, { placedFor: null }] });

/** Where this class can go: one stage normally, a choice of streams for Class 11, or leaving. */
function outcomesFor(cls: ClassKey) {
  if (cls.year === LAST_CLASS) return [{ value: LEFT, label: "Leaves the school" }];
  const next = cls.year + 1;
  const sameBranch = isClassInBranch(cls.branch, next);
  const stages = sameBranch ? [cls.branch] : SCHOOL_STAGES.filter((stage) => stage.years.includes(next)).map((stage) => stage.name);
  return stages.map((value) => ({
    value,
    label: stages.length > 1 ? `${yearLabel(next)}, ${value[0]}${value.slice(1).toLowerCase()}` : `Moves up to ${yearLabel(next)}`,
  }));
}

function requireSchoolClass(cls: ClassKey) {
  if (!IS_SCHOOL) throw notFound("Not available");
  if (!isClassInBranch(cls.branch, cls.year)) throw badRequest("That class isn't part of this stage");
}

/** True when the next class still has students from the old year, who would get mixed with these. */
async function nextClassNotDone(cls: ClassKey, target: number) {
  if (cls.year === LAST_CLASS) return false;
  const branches = outcomesFor(cls).map((outcome) => outcome.value);
  return Boolean(await User.exists({ ...waitingFor(target), branch: { $in: branches }, year: cls.year + 1 }));
}

export async function reviewClass(cls: ClassKey) {
  requireSchoolClass(cls);
  const target = targetYear();
  const [students, blocked] = await Promise.all([
    User.find({ ...waitingFor(target), ...cls }).select("name").sort({ rollNumber: 1 }).lean<ClassStudent[]>(),
    nextClassNotDone(cls, target),
  ]);
  const rollNos = await rollNumbersFor(students.map((student) => student._id));
  return {
    academicYear: yearName(target),
    outcomes: [...outcomesFor(cls), { value: STAY, label: `Stays in ${yearLabel(cls.year)}` }],
    blockedBy: blocked ? yearLabel(cls.year + 1) : null,
    students: students.map((student) => {
      const id = student._id.toString();
      return { _id: id, name: student.name, rollNo: rollNos.get(id) ?? "" };
    }),
  };
}

export async function moveClass(actor: JwtPayload, cls: ClassKey, moves: { userId: string; outcome: string }[]) {
  requireSchoolClass(cls);
  const target = targetYear();
  const allowed = new Set([STAY, ...outcomesFor(cls).map((outcome) => outcome.value)]);
  if (moves.some((move) => !allowed.has(move.outcome))) throw badRequest("That move isn't possible from this class");
  if (moves.some((move) => move.outcome !== STAY) && (await nextClassNotDone(cls, target))) {
    throw conflict(`Finish ${yearLabel(cls.year + 1)} first, so the two classes don't get mixed.`);
  }

  // Only students still in this class and not yet done, so sending the same list twice changes nothing.
  const waiting = { ...waitingFor(target), ...cls };
  const students = await User.find({ ...waiting, _id: { $in: moves.map((move) => move.userId) } })
    .select("name email placedFor")
    .lean<ClassStudent[]>();
  const outcomeOf = new Map(moves.map((move) => [move.userId, move.outcome]));
  if (students.some((student) => outcomeOf.get(student._id.toString()) === LEFT)) {
    students.filter((student) => outcomeOf.get(student._id.toString()) === LEFT).forEach((student) => refuseIfDemoEmail(student.email));
  }

  const done = { moved: 0, stayed: 0, left: 0 };
  for (const student of students) {
    const userId = student._id.toString();
    const outcome = outcomeOf.get(userId)!;
    const mine = { ...waiting, _id: student._id };
    if (outcome === STAY) {
      done.stayed += (await User.updateOne(mine, { placedFor: target })).modifiedCount;
    } else if (outcome === LEFT) {
      const { modifiedCount } = await User.updateOne(mine, { role: "former", leftAt: new Date(), placedFor: target });
      if (modifiedCount) await endAllSessions(userId);
      done.left += modifiedCount;
    } else {
      const next = { branch: outcome, year: cls.year + 1, section: cls.section };
      const { modifiedCount } = await User.updateOne(mine, { ...next, rollNumber: await nextSectionSerial(next), placedFor: target });
      if (modifiedCount) await Student.updateOne({ userId }, { branch: next.branch, semester: next.year * 2 - 1, section: next.section });
      done.moved += modifiedCount;
    }
  }

  if (done.moved + done.stayed + done.left > 0) {
    await logAudit(
      actor,
      "update",
      "Student",
      `Year end ${yearName(target)}, ${yearLabel(cls.year)} (${cls.branch}) ${cls.section}: ${done.moved} moved up, ${done.stayed} stayed, ${done.left} left`
    );
  }
  return done;
}

export async function listLeavers() {
  if (!IS_SCHOOL) throw notFound("Not available");
  const users = await User.find({ role: "former" }).select("name branch year section leftAt").sort({ leftAt: -1 }).limit(200).lean<IUser[]>();
  const rollNos = await rollNumbersFor(users.map((user) => user._id));
  return users.map((user) => ({
    _id: user._id.toString(),
    name: user.name,
    rollNo: rollNos.get(user._id.toString()) ?? "",
    lastClass: `${yearLabel(user.year ?? LAST_CLASS)} ${user.section ?? ""}`.trim(),
    leftAt: user.leftAt,
  }));
}

/** Undoes a leaver marked by mistake: back in the same class, and able to log in again. */
export async function restoreLeaver(actor: JwtPayload, userId: string) {
  if (!IS_SCHOOL) throw notFound("Not available");
  const user = await User.findOne({ _id: userId, role: "former" }).lean<IUser>();
  if (!user) throw notFound("Student not found");
  const placement = { branch: user.branch!, year: user.year!, section: user.section! };
  await User.updateOne(
    { _id: userId, role: "former" },
    { $set: { role: "student", rollNumber: await nextSectionSerial(placement) }, $unset: { leftAt: 1, placedFor: 1 } }
  );
  await logAudit(actor, "update", "Student", `Brought back ${user.name}, who had been marked as left`, userId);
  return { success: true };
}
