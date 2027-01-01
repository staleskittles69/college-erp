import { z } from "zod";
import { generateRandomPassword, hashPassword, validatePasswordStrength } from "@/lib/auth";
import { YEARS, classLabel, isClassInBranch } from "@/lib/academics";
import type { JwtPayload } from "@/lib/jwt";
import { reportError } from "@/lib/reportError";
import { knownBranches } from "@/server/departments/repository";
import { HttpError, conflict } from "@/server/http/errors";
import { addParent } from "@/server/parents/service";
import { findLoginByEmail, isParentOf, resetPassword as resetParentPassword } from "@/server/parents/repository";
import { moduleEnabled } from "@/server/platform/settings";
import { findStudentDoc, resetStudentPassword } from "@/server/students/repository";
import { addStudent } from "@/server/students/service";
import { findTeacherByUserId, resetTeacherPassword } from "@/server/teachers/repository";
import { addTeacher } from "@/server/teachers/service";
import { IS_SCHOOL } from "@/shared/institution";
import { type CheckedRow, type ImportKind, type ImportResult, type ImportRow, parseClassName, tidySection } from "@/shared/importRows";
import type { DepartmentDTO } from "@/shared/types";
import { deleteUnfinished, findImported, loginsByEmail, studentsInClasses } from "./repository";

// Admin → Import. A file is checked first (checkRows), then saved a few rows at a time (importRows).
// Saving goes through the same functions as adding one person by hand, so roll numbers, audit logs
// and parent links come out the same.

interface StudentValues {
  name: string;
  branch: string;
  semester: number;
  section: string;
  parent: { name: string; email: string; phone: string } | null;
}

interface TeacherValues {
  name: string;
  email: string;
  department: string;
}

const isEmail = (value: string) => z.email().safeParse(value).success;
const same = (value: string) => value.toLowerCase().replace(/\s+/g, " ").trim();

const findBranch = (departments: DepartmentDTO[], value: string) =>
  departments.find((department) => [department.name, department.slug, department.label].some((name) => same(name) === same(value)));

function readClass(row: ImportRow, departments: DepartmentDTO[], problems: string[]): { branch: string; semester: number } | null {
  if (!IS_SCHOOL) {
    const branch = findBranch(departments, row.branch ?? "");
    if (!branch) problems.push(row.branch ? `There is no branch called "${row.branch}"` : "The branch is missing");
    const semester = /^(sem(ester)?\s*)?\d+$/i.test(row.semester ?? "") ? Number(row.semester!.replace(/\D/g, "")) : 0;
    if (semester < 1 || semester > YEARS.length * 2) problems.push(`The semester must be 1 to ${YEARS.length * 2}`);
    return branch && semester ? { branch: branch.name, semester } : null;
  }

  const year = row.className ? parseClassName(row.className) : null;
  if (!year) {
    problems.push(row.className ? `"${row.className}" isn't a class. Use Nursery, LKG, UKG or 1 to 12` : "The class is missing");
    return null;
  }
  const stages = departments.filter((department) => isClassInBranch(department.name, year));
  const stage = stages.length > 1 ? findBranch(stages, row.stream ?? "") : stages[0];
  if (!stage) {
    problems.push(stages.length > 1 ? `${classLabel(year)} needs a stream: ${stages.map((option) => option.name.toLowerCase()).join(", ")}` : `${classLabel(year)} isn't set up yet`);
    return null;
  }
  return { branch: stage.name, semester: year * 2 - 1 };
}

function readStudent(row: ImportRow, departments: DepartmentDTO[], withParents: boolean) {
  const problems: string[] = [];
  const notes: string[] = [];
  if (!row.name) problems.push("The name is missing");
  const placed = readClass(row, departments, problems);
  const section = tidySection(row.section ?? "");
  if (!section) problems.push("The section is missing");

  const email = (row.parentEmail ?? "").toLowerCase();
  let parent: StudentValues["parent"] = null;
  if (withParents) {
    if (email && !isEmail(email)) problems.push("The parent's email isn't valid");
    else if (email && !row.parentName) problems.push("The parent's name is missing");
    else if (email) parent = { name: row.parentName!.slice(0, 100), email, phone: (row.parentPhone ?? "").slice(0, 20) };
    else if (row.parentName || row.parentPhone) notes.push("No parent email, so the parent gets no login and their details aren't saved");
  }
  const values: StudentValues | null = problems.length === 0 && placed ? { name: row.name!, ...placed, section, parent } : null;
  const year = placed ? Math.ceil(placed.semester / 2) : 0;
  const className = !placed ? "" : IS_SCHOOL ? classLabel(year) : `${placed.branch} semester ${placed.semester}`;
  return { problems, notes, values, year, place: [className, section].filter(Boolean).join(", ") };
}

function readTeacher(row: ImportRow, departments: DepartmentDTO[]) {
  const problems: string[] = [];
  const email = (row.email ?? "").toLowerCase();
  if (!row.name) problems.push("The name is missing");
  if (!isEmail(email)) problems.push(email ? "The email isn't valid" : "The email is missing");
  const department = findBranch(departments, row.department ?? "");
  if (!department) problems.push(row.department ? `There is no "${row.department}" on this site` : "The department is missing");
  const values: TeacherValues | null = problems.length === 0 ? { name: row.name!, email, department: department!.slug } : null;
  return { problems, values, place: department?.label ?? "" };
}

export async function checkRows(kind: ImportKind, rows: ImportRow[]): Promise<CheckedRow[]> {
  const departments = await knownBranches();

  if (kind === "teachers") {
    const logins = await loginsByEmail(rows.map((row) => (row.email ?? "").toLowerCase()));
    const seen = new Set<string>();
    return rows.map((row) => {
      const { problems, place } = readTeacher(row, departments);
      const email = (row.email ?? "").toLowerCase();
      if (email && logins.has(email)) problems.push("This email already has a login");
      else if (email && seen.has(email)) problems.push("This email is in the file twice");
      seen.add(email);
      return { key: row.key, place, problems, notes: [], duplicate: false, parentLink: null };
    });
  }

  const withParents = await moduleEnabled("parents");
  const read = rows.map((row) => readStudent(row, departments, withParents));
  const [logins, enrolled] = await Promise.all([
    loginsByEmail(read.flatMap(({ values }) => values?.parent?.email ?? [])),
    studentsInClasses(read.flatMap(({ values, year }) => (values ? [{ branch: values.branch, year }] : []))),
  ]);
  const nameKey = (student: { branch: string; year: number; section: string; name: string }) =>
    [student.branch, student.year, same(student.section), same(student.name)].join("|");
  const seen = new Set(enrolled.map(nameKey));
  const parentsInFile = new Map<string, string>();

  return read.map(({ problems, notes, values, year, place }, index) => {
    const checked: CheckedRow = { key: rows[index].key, place, problems, notes, duplicate: false, parentLink: null };
    if (!values) return checked;
    const key = nameKey({ ...values, year });
    checked.duplicate = seen.has(key);
    seen.add(key);

    if (values.parent) {
      const { name, email } = values.parent;
      const login = logins.get(email);
      const earlier = parentsInFile.get(email);
      if (login && login.role !== "parent") problems.push("The parent's email is already used by a staff or student login");
      else if (login) checked.parentLink = { name: login.name, confirm: true };
      // Brothers and sisters in one file: the same name and email twice is the same parent.
      else if (earlier !== undefined) checked.parentLink = { name: earlier, confirm: same(earlier) !== same(name) };
      else parentsInFile.set(email, name);
    }
    return checked;
  });
}

/** A random password that passes the rules, which refuse one containing part of the person's name. */
function newPassword(identifiers: string[]): string {
  for (;;) {
    const password = generateRandomPassword();
    if (!validatePasswordStrength(password, identifiers)) return password;
  }
}

const UNFINISHED_AFTER_MS = 60_000;

/**
 * The account an earlier try at this row already made, if any. A login without its profile means
 * that try was cut off halfway: it's cleared away, unless it may still be running.
 */
async function alreadyImported(key: string, role: "student" | "teacher") {
  const user = await findImported(key, role);
  if (!user) return null;
  const userId = user._id.toString();
  if (role === "student") {
    const student = await findStudentDoc(userId);
    if (student) return { ...user, userId, rollNo: student.rollNo };
  } else if (await findTeacherByUserId(userId)) return { ...user, userId, rollNo: undefined };
  if (Date.now() - user.createdAt.getTime() < UNFINISHED_AFTER_MS) throw conflict("This row is still being saved. Try again in a minute.");
  await deleteUnfinished(userId);
  return null;
}

/** Import keys are unique across all accounts, and a row can make two: the student and their parent. */
const parentKey = (row: ImportRow) => `${row.key}:parent`;

async function importParent(actor: JwtPayload, row: ImportRow, studentId: string, parent: NonNullable<StudentValues["parent"]>, linkParent: boolean): Promise<Partial<ImportResult>> {
  try {
    const existing = await findLoginByEmail(parent.email);
    if (existing && (await isParentOf(existing._id.toString(), studentId))) {
      const made = await findImported(parentKey(row), "parent");
      if (!made?.mustChangePassword) return { parentLogin: parent.email };
      const password = newPassword([]);
      await resetParentPassword(made._id.toString(), await hashPassword(password));
      return { parentLogin: parent.email, parentPassword: password };
    }
    const added = await addParent(actor, { studentId, ...parent, linkExisting: linkParent, importKey: parentKey(row) });
    return { parentLogin: added.email, parentPassword: added.plainPassword };
  } catch (error) {
    // The student is saved either way, so their password must still reach the admin.
    if (!(error instanceof HttpError)) reportError("Import: couldn't add a parent", error);
    return { note: `The student was added, but not the parent${error instanceof HttpError ? `: ${error.message}` : ". Add them from the student's page."}` };
  }
}

async function importStudent(actor: JwtPayload, row: ImportRow, values: StudentValues, linkParent: boolean): Promise<ImportResult> {
  const { parent, ...details } = values;
  let password: string | undefined = newPassword([values.name]);
  let student: { userId: string; login?: string; rollNo?: string };

  const earlier = await alreadyImported(row.key, "student");
  if (earlier) {
    // Its password was never shown to anyone, so make a new one unless they're already using it.
    if (earlier.mustChangePassword) await resetStudentPassword(earlier.userId, await hashPassword(password));
    else password = undefined;
    student = { userId: earlier.userId, login: earlier.email, rollNo: earlier.rollNo };
  } else {
    const added = await addWithRetry(() => addStudent(actor, { ...details, password: password!, importKey: row.key }));
    student = { userId: added.userId, login: added.email, rollNo: added.rollNo };
  }

  const parentResult = parent ? await importParent(actor, row, student.userId, parent, linkParent) : {};
  return { key: row.key, ok: true, login: student.login, rollNo: student.rollNo, password, ...parentResult };
}

/** Someone adding a student to the same class at the same moment takes its serial number. The next one is free. */
async function addWithRetry<T>(add: () => Promise<T>, tries = 3): Promise<T> {
  try {
    return await add();
  } catch (error) {
    if (tries > 1 && error instanceof HttpError && error.status === 409) return addWithRetry(add, tries - 1);
    throw error;
  }
}

async function importTeacher(actor: JwtPayload, row: ImportRow, values: TeacherValues): Promise<ImportResult> {
  const password = newPassword([values.name, values.email]);
  const earlier = await alreadyImported(row.key, "teacher");
  if (!earlier) {
    const added = await addTeacher(actor, { ...values, password, importKey: row.key });
    return { key: row.key, ok: true, login: added.email, password };
  }
  if (!earlier.mustChangePassword) return { key: row.key, ok: true, login: earlier.email };
  await resetTeacherPassword(earlier._id, await hashPassword(password));
  return { key: row.key, ok: true, login: earlier.email, password };
}

/**
 * Saves a few rows, one after another because each roll number follows the last. A row that fails is
 * reported on its own: the others are already saved, and their passwords are only ever shown here.
 */
export async function importRows(actor: JwtPayload, kind: ImportKind, rows: (ImportRow & { linkParent: boolean })[]): Promise<ImportResult[]> {
  const [departments, withParents] = await Promise.all([knownBranches(), moduleEnabled("parents")]);
  const results: ImportResult[] = [];
  for (const { linkParent, ...row } of rows) {
    try {
      if (kind === "teachers") {
        const { problems, values } = readTeacher(row, departments);
        results.push(values ? await importTeacher(actor, row, values) : { key: row.key, ok: false, error: problems.join(". ") });
      } else {
        const { problems, values } = readStudent(row, departments, withParents);
        results.push(values ? await importStudent(actor, row, values, linkParent) : { key: row.key, ok: false, error: problems.join(". ") });
      }
    } catch (error) {
      if (!(error instanceof HttpError)) reportError("Import: couldn't save a row", error);
      results.push({ key: row.key, ok: false, error: error instanceof HttpError ? error.message : "Something went wrong. Try this one again." });
    }
  }
  return results;
}
