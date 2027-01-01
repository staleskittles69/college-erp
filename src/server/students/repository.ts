import mongoose from "mongoose";
import User from "@/models/User";
import Student, { IStudent } from "@/models/Student";
import Teacher from "@/models/Teacher";
import type { TeachingAssignment } from "@/lib/studentStats";
import { escapeRegex, toIdString } from "@/lib/utils";
import { IS_SCHOOL } from "@/shared/institution";
import { academicStartYear, rollNoPrefix } from "@/lib/utils/rollNumber";
import type { StudentSummary } from "@/shared/types";

// A student is two documents (see models/User.ts and models/Student.ts):
//   User    — login (email derived from rollNo), name, and class placement: branch, year, section,
//             and rollNumber (the serial number within the section).
//   Student — admissions profile, the academic roll number (rollNo), and the semester; name, branch
//             and section mirror User, and User.year is always ceil(semester / 2).
// Writes that touch a shared field go through createStudentAccount() / updateStudentPlacement(),
// which keep both in step. Reads of class placement use User.

export interface Placement {
  branch: string;
  year: number;
  section: string;
}

export function findUserPlacement(userId: string) {
  return User.findById(userId).select("branch year section").lean<{ branch?: string; year?: number; section?: string }>();
}

export function countStudentsInClasses(teaching: TeachingAssignment[]) {
  const classes = teaching.flatMap((assignment) =>
    assignment.sections.map((section) => ({ branch: assignment.branch, year: assignment.year, section }))
  );
  return classes.length === 0 ? Promise.resolve(0) : User.countDocuments({ role: "student", $or: classes });
}

/** User ids of the students a notice reaches; a null branch or year means "any". */
export async function studentUserIdsFor(target: { branch: string | null; year: number | null }): Promise<string[]> {
  const filter: Record<string, unknown> = { role: "student" };
  if (target.branch) filter.branch = target.branch;
  if (target.year) filter.year = target.year;
  const users = await User.find(filter).select("_id").lean<Array<{ _id: mongoose.Types.ObjectId }>>();
  return users.map((user) => user._id.toString());
}

/** userId -> academic roll number (e.g. "25CSE00001"). */
export async function rollNumbersFor(userIds: (string | mongoose.Types.ObjectId)[]): Promise<Map<string, string>> {
  if (userIds.length === 0) return new Map();
  const students = await Student.find({ userId: { $in: userIds } }).select("userId rollNo").lean<{ userId: mongoose.Types.ObjectId; rollNo: string }[]>();
  return new Map(students.map((student) => [student.userId.toString(), student.rollNo]));
}

/** User ids of students whose roll number or name contains `search` (case-insensitive). */
export async function studentUserIdsMatching(search: string, limit = 500): Promise<mongoose.Types.ObjectId[]> {
  const pattern = { $regex: escapeRegex(search), $options: "i" };
  const students = await Student.find({ $or: [{ rollNo: pattern }, { name: pattern }] })
    .select("userId")
    .limit(limit)
    .lean<{ userId: mongoose.Types.ObjectId }[]>();
  return students.map((student) => student.userId);
}

/**
 * Students as listed to staff: a class (any of branch / year / section), or up to 10 search hits
 * by name, email or roll number.
 */
export async function listStudents(query: { branch?: string; year?: number; section?: string; search?: string }): Promise<(StudentSummary & { email?: string })[]> {
  const filter: Record<string, unknown> = { role: "student" };
  if (query.search) {
    const pattern = { $regex: escapeRegex(query.search), $options: "i" };
    // rollNo lives on Student, so a roll-number search is a separate lookup merged in.
    const byRollNo = await Student.find({ rollNo: pattern }).select("userId").lean<{ userId: mongoose.Types.ObjectId }[]>();
    filter.$or = [{ name: pattern }, { email: pattern }, { _id: { $in: byRollNo.map((student) => student.userId) } }];
  } else {
    if (query.branch) filter.branch = query.branch;
    if (query.section) filter.section = query.section;
    if (query.year) filter.year = query.year;
    // Children admitted early for next year aren't in this year's registers. Search still finds them.
    if (IS_SCHOOL) filter.startsFrom = { $not: { $gt: academicStartYear() } };
  }

  const users = await User.find(filter)
    .select("name email branch year section")
    .sort({ rollNumber: 1 })
    .limit(query.search ? 10 : 0)
    .lean<Array<{ _id: mongoose.Types.ObjectId; name: string; email?: string; branch: string; year: number; section: string }>>();
  // The roll number shown is always the academic one (Student.rollNo), never the section serial.
  const rollNos = await rollNumbersFor(users.map((user) => user._id));
  return users.map((user) => {
    const id = toIdString(user._id);
    return { _id: id, name: user.name, rollNo: rollNos.get(id) ?? "", email: user.email, branch: user.branch, year: user.year, section: user.section };
  });
}

/** Next serial number (User.rollNumber) within one section: the highest there plus 1. */
export async function nextSectionSerial(placement: Placement): Promise<number> {
  const last = await User.findOne({ role: "student", ...placement }).sort({ rollNumber: -1 }).select("rollNumber").lean<{ rollNumber?: number } | null>();
  return (last?.rollNumber ?? 0) + 1;
}

/**
 * Next sequence for the academic roll number (its last 5 digits). It counts across the whole
 * branch + year, e.g. 25CSE00600 -> 25CSE00601.
 */
export async function nextRollNoSequence(branch: string, year: number, rollCode?: string | null, joining = new Date()): Promise<number> {
  const prefix = rollNoPrefix(branch, year, joining, rollCode);
  // Fixed width ({prefix}{5 digits}), so sorting the text descending gives the highest number.
  const last = await Student.findOne({ rollNo: { $regex: new RegExp(`^${prefix}[0-9]{5}$`) } })
    .sort({ rollNo: -1 })
    .select("rollNo")
    .lean<{ rollNo: string } | null>();
  return (last ? Number(last.rollNo.slice(prefix.length)) : 0) + 1;
}

export function emailInUse(email: string, exceptUserId?: string) {
  return User.exists(exceptUserId ? { email, _id: { $ne: exceptUserId } } : { email }).then(Boolean);
}

/** Creates the User + Student pair. If the Student can't be saved, the User is removed again. */
export async function createStudentAccount(
  input: Placement & { semester: number; name: string; email: string; passwordHash: string; rollNumber: number; rollNo: string; academicYear?: number; importKey?: string }
) {
  const now = academicStartYear();
  const joins = input.academicYear ?? now;
  const user = await User.create({
    name: input.name,
    email: input.email,
    rollNumber: input.rollNumber,
    branch: input.branch,
    year: input.year,
    section: input.section,
    password: input.passwordHash,
    role: "student",
    ...(input.importKey && { importKey: input.importKey }),
    ...(IS_SCHOOL && { placedFor: joins, ...(joins > now && { startsFrom: joins }) }),
    // The admin knows this password, so the student must replace it on first login.
    mustChangePassword: true,
  });
  try {
    const student = await Student.create({
      userId: user._id,
      name: input.name,
      rollNo: input.rollNo,
      branch: input.branch,
      semester: input.semester,
      section: input.section,
    });
    return { user, student };
  } catch (error) {
    await User.deleteOne({ _id: user._id });
    throw error;
  }
}

export function findStudentProfile(userId: string) {
  return Student.findOne({ userId }).populate("userId", "email").lean<IStudent & { userId: { _id: mongoose.Types.ObjectId; email?: string } | null }>();
}

export function findStudentDoc(userId: string) {
  return Student.findOne({ userId }).lean<IStudent>();
}

export function findStudentUser(userId: string) {
  return User.findById(userId)
    .select("name email role branch year section rollNumber")
    .lean<{ _id: mongoose.Types.ObjectId; name: string; email?: string; role: string; branch?: string; year?: number; section?: string; rollNumber?: number }>();
}

export type ProfileFields = Pick<IStudent, "personalDetails" | "educationDetails" | "parentDetails" | "guardianDetails">;

/**
 * Applies an admin edit to both documents. Name and class placement are written to User and
 * Student together; a change of class also gives the student the next serial number in the new
 * section; a new roll number also changes the login email it's derived from.
 */
export async function updateStudentPlacement(
  userId: string,
  changes: { name?: string; branch?: string; semester?: number; section?: string; rollNo?: string; email?: string } & Partial<ProfileFields>,
  newSectionSerial?: number
) {
  const userChanges: Record<string, unknown> = {};
  const studentChanges: Record<string, unknown> = {};
  if (changes.name != null) userChanges.name = studentChanges.name = changes.name;
  if (changes.branch != null) userChanges.branch = studentChanges.branch = changes.branch;
  if (changes.section != null) userChanges.section = studentChanges.section = changes.section;
  if (changes.semester != null) {
    studentChanges.semester = changes.semester;
    userChanges.year = Math.ceil(changes.semester / 2);
  }
  if (newSectionSerial != null) userChanges.rollNumber = newSectionSerial;
  if (changes.rollNo != null) studentChanges.rollNo = changes.rollNo;
  if (changes.email != null) userChanges.email = changes.email;
  for (const field of ["personalDetails", "educationDetails", "parentDetails", "guardianDetails"] as const) {
    if (changes[field] != null) studentChanges[field] = changes[field];
  }

  if (Object.keys(userChanges).length > 0) await User.updateOne({ _id: userId, role: "student" }, userChanges, { runValidators: true });
  return Student.findOneAndUpdate({ userId }, studentChanges, { returnDocument: "after", runValidators: true }).lean<IStudent>();
}

export function resetStudentPassword(userId: string, passwordHash: string) {
  return User.findByIdAndUpdate(userId, { password: passwordHash, mustChangePassword: true, failedLoginAttempts: 0, lockUntil: null });
}

export async function deleteStudentAccount(userId: string, studentId: mongoose.Types.ObjectId) {
  await User.findByIdAndDelete(userId);
  await Student.findByIdAndDelete(studentId);
}

/** Teachers assigned to this class, for the student's "new query" picker. */
export async function teachersOfClass(placement: Placement) {
  const teachers = await Teacher.find({
    teaching: { $elemMatch: { branch: placement.branch, year: placement.year, sections: placement.section } },
  })
    .select("name userId")
    .sort({ name: 1 })
    .lean<Array<{ userId: mongoose.Types.ObjectId; name: string }>>();
  return teachers.map((teacher) => ({ userId: teacher.userId.toString(), name: teacher.name }));
}

export interface StudentSyncIssue {
  userId: string;
  rollNo: string;
  problems: string[];
}

/** Students whose User and Student documents disagree, for scripts/check-student-sync.ts. */
export async function findSyncIssues(): Promise<StudentSyncIssue[]> {
  const [users, students] = await Promise.all([
    User.find({ role: { $in: ["student", "former"] } }).select("name branch year section").lean<Array<{ _id: mongoose.Types.ObjectId; name: string; branch?: string; year?: number; section?: string }>>(),
    Student.find().select("userId name rollNo branch semester section").lean<IStudent[]>(),
  ]);
  const studentByUser = new Map(students.map((student) => [student.userId.toString(), student]));
  const issues: StudentSyncIssue[] = [];
  for (const user of users) {
    const student = studentByUser.get(user._id.toString());
    studentByUser.delete(user._id.toString());
    if (!student) {
      issues.push({ userId: user._id.toString(), rollNo: "", problems: ["no Student document"] });
      continue;
    }
    const problems: string[] = [];
    if (student.name !== user.name) problems.push(`name "${student.name}" ≠ "${user.name}"`);
    if (student.branch !== user.branch) problems.push(`branch ${student.branch} ≠ ${user.branch}`);
    if (student.section !== user.section) problems.push(`section ${student.section} ≠ ${user.section}`);
    if (user.year != null && Math.ceil(student.semester / 2) !== user.year) problems.push(`semester ${student.semester} ≠ year ${user.year}`);
    if (problems.length) issues.push({ userId: user._id.toString(), rollNo: student.rollNo, problems });
  }
  for (const orphan of studentByUser.values()) {
    issues.push({ userId: orphan.userId.toString(), rollNo: orphan.rollNo, problems: ["no User account"] });
  }
  return issues;
}
