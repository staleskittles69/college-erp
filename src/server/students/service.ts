import { NextRequest } from "next/server";
import type { JwtPayload } from "@/lib/jwt";
import { hashPassword, validatePasswordStrength } from "@/lib/auth";
import { YEARS, isClassInBranch, yearLabel } from "@/lib/academics";
import { IS_SCHOOL } from "@/shared/institution";
import { WRONG_STAGE } from "@/server/http/schemas";
import { formatRollNo, rollNoToEmail } from "@/lib/utils/rollNumber";
import { summarizeAttendance, summarizeMarks, teachesClass } from "@/lib/studentStats";
import { logAudit } from "@/server/audit/log";
import { refuseIfDemoEmail, refuseIfDemoUser } from "@/server/auth/demo";
import { logAuthEvent } from "@/server/auth/events";
import { endAllSessions } from "@/server/auth/sessions";
import { findDepartmentByBranch } from "@/server/departments/repository";
import { findTeacherByUserId } from "@/server/teachers/repository";
import { attendanceForProgress } from "@/server/attendance/repository";
import { marksForProgress } from "@/server/marks/repository";
import { badRequest, conflict, forbidden, notFound } from "@/server/http/errors";
import { deleteStudentRecords } from "./records";
import {
  ProfileFields,
  createStudentAccount,
  deleteStudentAccount,
  emailInUse,
  findStudentDoc,
  findStudentProfile,
  findStudentUser,
  nextRollNoSequence,
  nextSectionSerial,
  resetStudentPassword,
  teachersOfClass,
  updateStudentPlacement,
} from "./repository";

/** "CSE sem 3" in a college, "PRIMARY Class 5" in a school. */
const placeOf = (student: { branch: string; semester: number }) =>
  IS_SCHOOL ? `${student.branch} ${yearLabel(Math.ceil(student.semester / 2))}` : `${student.branch} sem ${student.semester}`;
const isDuplicateKey = (error: unknown) => (error as { code?: number }).code === 11000;
const sectionLabel = (section: string) => (/^\d+$/.test(section) ? `Section ${section}` : section);

/** `academicYear` is for schools admitting a child ahead of time; it defaults to the current year. */
export async function addStudent(
  actor: JwtPayload,
  input: { name: string; password: string; branch: string; semester: number; section: string; academicYear?: number; importKey?: string }
) {
  const passwordError = validatePasswordStrength(input.password, [input.name]);
  if (passwordError) throw badRequest(passwordError);

  const year = Math.ceil(input.semester / 2);
  const placement = { branch: input.branch, year, section: sectionLabel(input.section) };
  const department = await findDepartmentByBranch(input.branch);
  // Any day inside the year they join: the roll number starts with that year.
  const joining = input.academicYear === undefined ? new Date() : new Date(Date.UTC(input.academicYear, 8, 1));

  // Two different numbers: the serial within the section (User.rollNumber, from 1 in each section)
  // and the academic roll number (Student.rollNo), which counts across the whole branch + year.
  // The roll number (and the login email derived from it) is always generated, never typed in.
  const [rollNumber, sequence] = await Promise.all([nextSectionSerial(placement), nextRollNoSequence(input.branch, year, department?.rollCode, joining)]);
  const rollNo = formatRollNo(input.branch, year, sequence, joining, department?.rollCode);
  const email = rollNoToEmail(rollNo);
  if (await emailInUse(email)) throw badRequest("A student with this roll number already exists");

  try {
    const { user, student } = await createStudentAccount({
      ...placement,
      semester: input.semester,
      name: input.name,
      email,
      passwordHash: await hashPassword(input.password),
      rollNumber,
      rollNo,
      academicYear: input.academicYear,
      importKey: input.importKey,
    });
    await logAudit(
      actor,
      "create",
      "Student",
      `Created student ${student.name} (${placeOf(student)}, roll ${student.rollNo})`,
      student._id.toString()
    );
    return {
      _id: student._id.toString(),
      userId: user._id.toString(),
      email: user.email,
      name: student.name,
      rollNo: student.rollNo,
      branch: student.branch,
      semester: student.semester,
      section: student.section,
    };
  } catch (error) {
    // Another student was added to the same section at the same moment and took this serial number.
    if (isDuplicateKey(error)) throw conflict("Another student was just added to this class. Please try again.");
    throw error;
  }
}

function serializeProfile(student: NonNullable<Awaited<ReturnType<typeof findStudentDoc>>>) {
  return {
    _id: student._id.toString(),
    name: student.name,
    rollNo: student.rollNo,
    branch: student.branch,
    semester: student.semester,
    section: student.section,
    personalDetails: student.personalDetails ?? {},
    educationDetails: student.educationDetails ?? [],
    parentDetails: student.parentDetails ?? {},
    guardianDetails: student.guardianDetails ?? {},
  };
}

/**
 * The full admission record (Aadhaar, bank, caste, income): admins and the student themself only.
 * Teachers use teacherViewOfStudent(), which leaves those fields out.
 */
export async function studentRecord(actor: JwtPayload, userId: string) {
  const isSelf = actor.role === "student" && actor.userId === userId;
  if (actor.role !== "admin" && !isSelf) throw forbidden();
  const student = await findStudentProfile(userId);
  if (!student) throw notFound("Student not found");
  return { ...serializeProfile(student), userId: student.userId?._id.toString(), email: student.userId?.email };
}

export async function editStudent(
  request: NextRequest,
  actor: JwtPayload,
  userId: string,
  changes: { name?: string; rollNo?: string; branch?: string; semester?: number; section?: string; newPassword?: string } & Partial<ProfileFields>
) {
  if (changes.newPassword != null) {
    const strengthError = validatePasswordStrength(changes.newPassword);
    if (strengthError) throw badRequest(strengthError);
  }

  const [student, user] = await Promise.all([findStudentDoc(userId), findStudentUser(userId)]);
  if (!student || !user) throw notFound("Student not found");
  // A new password or roll number would change the demo student's login.
  if (changes.newPassword != null || (changes.rollNo != null && changes.rollNo !== student.rollNo)) {
    refuseIfDemoEmail(user.email);
  }

  const { newPassword, ...edit } = changes;
  const section = edit.section != null ? sectionLabel(edit.section) : undefined;

  // A new roll number means a new login: the email is derived from it.
  let email: string | undefined;
  if (edit.rollNo != null && edit.rollNo !== student.rollNo) {
    email = rollNoToEmail(edit.rollNo);
    if (await emailInUse(email, userId)) throw badRequest("A student with this roll number already exists");
  }

  // Moving to another class takes the next serial number there (serials are unique per section).
  const next = {
    branch: edit.branch ?? user.branch ?? student.branch,
    year: edit.semester != null ? Math.ceil(edit.semester / 2) : user.year ?? Math.ceil(student.semester / 2),
    section: section ?? user.section ?? student.section,
  };
  if (IS_SCHOOL && (edit.branch != null || edit.semester != null) && YEARS.includes(next.year) && !isClassInBranch(next.branch, next.year)) {
    throw badRequest(WRONG_STAGE);
  }
  const movesClass = next.branch !== user.branch || next.year !== user.year || next.section !== user.section;
  const serial = movesClass ? await nextSectionSerial(next) : undefined;

  let updated;
  try {
    updated = await updateStudentPlacement(userId, { ...edit, section, email }, serial);
  } catch (error) {
    if (isDuplicateKey(error)) throw conflict("Another student was just added to this class. Please try again.");
    throw error;
  }
  if (!updated) throw notFound("Student not found");

  if (newPassword != null) {
    await resetStudentPassword(userId, await hashPassword(newPassword));
    // Anyone logged in with the old password is signed out.
    await endAllSessions(userId);
    await logAuthEvent(request, { type: "password_reset_by_admin", userId, userName: updated.name, role: "student" });
  }

  await logAudit(
    actor,
    "update",
    "Student",
    `Updated student ${updated.name} (${placeOf(updated)}, roll ${updated.rollNo})${newPassword != null ? " (password reset)" : ""}`,
    updated._id.toString()
  );
  return serializeProfile(updated);
}

export async function removeStudent(actor: JwtPayload, userId: string) {
  const student = await findStudentDoc(userId);
  if (!student) throw notFound("Student not found");
  await refuseIfDemoUser(userId);

  // Sign them out first so they can't book anything mid-delete, and clear their records before the
  // account itself: if a step fails, the student is still there and the delete can just be retried.
  await endAllSessions(userId);
  await deleteStudentRecords(userId);
  await deleteStudentAccount(userId, student._id);

  await logAudit(
    actor,
    "delete",
    "Student",
    `Deleted student ${student.name} (${placeOf(student)}, roll ${student.rollNo}) with their attendance, marks, fees and bookings`,
    student._id.toString()
  );
  return { success: true };
}

export async function myTeachers(userId: string) {
  const user = await findStudentUser(userId);
  if (!user?.branch || !user.year || !user.section) return [];
  return teachersOfClass({ branch: user.branch, year: user.year, section: user.section });
}

/**
 * One student's progress and contact details, for a teacher who teaches that student's class.
 * Only contact fields come from the admissions record — never ID numbers, bank details, income,
 * caste or anything else.
 */
export async function teacherViewOfStudent(teacherUserId: string, userId: string) {
  const [teacher, user, student] = await Promise.all([findTeacherByUserId(teacherUserId), findStudentUser(userId), findStudentDoc(userId)]);
  if (!teacher) throw notFound("Teacher not found");
  if (!user || user.role !== "student" || !student) throw notFound("Student not found");
  if (!teachesClass(teacher.teaching ?? [], user)) throw forbidden();

  const [attendanceRecords, markRecords] = await Promise.all([attendanceForProgress(userId), marksForProgress(userId)]);
  const attendance = summarizeAttendance(attendanceRecords);
  const marks = summarizeMarks(markRecords);
  const personal = student.personalDetails;
  const parent = student.parentDetails;
  const guardian = student.guardianDetails;

  return {
    profile: {
      name: student.name,
      rollNo: student.rollNo,
      email: user.email ?? null,
      branch: user.branch ?? student.branch,
      year: user.year ?? null,
      section: user.section ?? student.section,
    },
    atRisk: { lowAttendance: attendance.lowAttendance, backlogCount: marks.backlogCount },
    attendance,
    marks,
    contact: {
      student: { mobile: personal?.mobileNo ?? null, phone: personal?.phoneNo ?? null },
      father: { name: parent?.fatherName ?? null, mobile: parent?.fatherMobileNo ?? null, email: parent?.fatherEmail ?? null },
      mother: { name: parent?.motherName ?? null, mobile: parent?.motherMobileNo ?? null, email: parent?.motherEmail ?? null },
      parentPhone: parent?.phoneNo ?? null,
      guardian: { name: guardian?.name ?? null, mobile: guardian?.mobile ?? null, phone: guardian?.phone ?? null },
    },
  };
}

