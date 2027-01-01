import { NextRequest } from "next/server";
import type { JwtPayload } from "@/lib/jwt";
import { generateRandomPassword, hashPassword, validatePasswordStrength } from "@/lib/auth";
import { DAILY_ATTENDANCE } from "@/lib/academics";
import { IS_SCHOOL } from "@/shared/institution";
import { collegeDateISO } from "@/lib/utils";
import { weekdayIndex } from "@/lib/leave";
import type { ITeacher } from "@/models/Teacher";
import { reportError } from "@/lib/reportError";
import { logAudit } from "@/server/audit/log";
import { refuseIfDemoUser } from "@/server/auth/demo";
import { logAuthEvent } from "@/server/auth/events";
import { endAllSessions } from "@/server/auth/sessions";
import { addUserToGroupConversation, removeUserFromGroupConversation } from "@/server/messaging/repository";
import { removeMentorships, sectionsMentoredBy } from "@/server/sectionMentors/repository";
import { isOnApprovedLeave } from "@/server/leave/repository";
import { countOpenQueriesFor } from "@/server/queries/repository";
import { countUpcomingTestsBy } from "@/server/tests/repository";
import { countStudentsInClasses } from "@/server/students/repository";
import { badRequest, notFound } from "@/server/http/errors";
import { classKey, getAttendanceTakenClassKeys, getTeacherClasses } from "./schedule";
import {
  createTeacherAccount,
  deleteTeacherAccount,
  emailTaken,
  findTeacherById,
  findTeacherByUserId,
  findTeacherWithEmail,
  resetTeacherPassword,
  subjectNamesFor,
  substitutionsOn,
  teacherNamesById,
  updateTeacher,
} from "./repository";

export async function requireTeacherProfile(userId: string) {
  const teacher = await findTeacherByUserId(userId);
  if (!teacher) throw notFound("Teacher not found");
  return teacher;
}

export async function addTeacher(actor: JwtPayload, input: { name: string; email: string; department: string; password?: string; importKey?: string }) {
  // No password given → generate one. Either way the teacher must replace it on first login.
  const plainPassword = input.password || generateRandomPassword();
  const passwordError = validatePasswordStrength(plainPassword, [input.email, input.name]);
  if (passwordError) throw badRequest(passwordError);

  // Login lowercases what's typed, so store emails lowercased too.
  const email = input.email.trim().toLowerCase();
  if (await emailTaken(email)) throw badRequest("Email already registered");

  const { user, teacher } = await createTeacherAccount({
    name: input.name,
    email,
    passwordHash: await hashPassword(plainPassword),
    department: input.department,
    importKey: input.importKey,
  });
  await logAudit(actor, "create", "Teacher", `Created teacher ${teacher.name} (${teacher.department})`, teacher._id.toString());

  try {
    await addUserToGroupConversation(user._id.toString(), input.name, "teacher");
  } catch (error) {
    // The All Staff group self-heals on next read — never let this block teacher creation.
    reportError("Failed to add new teacher to staff group conversation", error);
  }

  return { id: teacher._id.toString(), name: teacher.name, email: user.email, department: teacher.department, teaching: [], plainPassword };
}

export async function editTeacher(
  request: NextRequest,
  actor: JwtPayload,
  id: string,
  changes: { name?: string; department?: string; teaching?: ITeacher["teaching"]; newPassword?: string }
) {
  const existing = await findTeacherById(id);
  if (!existing) throw notFound("Teacher not found");
  if (changes.newPassword != null) await refuseIfDemoUser(existing.userId.toString());

  if (changes.newPassword != null) {
    const strengthError = validatePasswordStrength(changes.newPassword, [existing.name]);
    if (strengthError) throw badRequest(strengthError);
  }

  const { newPassword, ...profile } = changes;
  const teacher = (await updateTeacher(id, profile))!;

  if (newPassword != null) {
    await resetTeacherPassword(teacher.userId, await hashPassword(newPassword));
    // Anyone logged in with the old password is signed out.
    await endAllSessions(teacher.userId.toString());
    await logAuthEvent(request, { type: "password_reset_by_admin", userId: teacher.userId.toString(), userName: teacher.name, role: "teacher" });
  }

  await logAudit(actor, "update", "Teacher", `Updated teacher ${teacher.name}${newPassword != null ? " (password reset)" : ""}`, teacher._id.toString());
  return findTeacherWithEmail(id);
}

export async function removeTeacher(actor: JwtPayload, id: string) {
  const teacher = await findTeacherById(id);
  if (!teacher) throw notFound("Teacher not found");
  await refuseIfDemoUser(teacher.userId.toString());

  // Their sections are left without a mentor; the admin picks a new one on each section's page.
  await removeMentorships(teacher.userId.toString());
  await deleteTeacherAccount(teacher);
  await endAllSessions(teacher.userId.toString());

  try {
    await removeUserFromGroupConversation(teacher.userId.toString());
  } catch (error) {
    reportError("Failed to remove deleted teacher from staff group conversation", error);
  }
  await logAudit(actor, "delete", "Teacher", `Deleted teacher ${teacher.name} (${teacher.department})`, teacher._id.toString());
  return { success: true };
}

async function classTeacherClasses(userId: string) {
  const teaching: { branch: string; year: number; sections: string[] }[] = [];
  for (const { branch, year, section } of await sectionsMentoredBy(userId)) {
    const existing = teaching.find((item) => item.branch === branch && item.year === year);
    if (existing) existing.sections.push(section);
    else teaching.push({ branch, year, sections: [section] });
  }
  return teaching;
}

/**
 * The teacher's classes and subjects. With `includeCovering`, today's covered classes are added —
 * the Attendance page needs those; other pages (notices, assignments, resources) shouldn't offer them.
 */
export async function myClasses(userId: string, includeCovering: boolean) {
  const teacher = await findTeacherByUserId(userId);
  if (!teacher) return { teaching: [], subjects: [] };

  // In a school the Attendance page is the daily register, which belongs to the class teacher.
  if (IS_SCHOOL && includeCovering) return { teaching: await classTeacherClasses(userId), subjects: [DAILY_ATTENDANCE.subject] };

  const teaching = teacher.teaching.map((assignment) => ({ branch: assignment.branch, year: assignment.year, sections: [...assignment.sections] }));
  const subjects = await subjectNamesFor(teacher);

  if (includeCovering) {
    for (const cover of await substitutionsOn(teacher._id, new Date(collegeDateISO()), "substitute")) {
      const existing = teaching.find((item) => item.branch === cover.branch && item.year === cover.semester);
      if (!existing) teaching.push({ branch: cover.branch, year: cover.semester, sections: [cover.section] });
      else if (!existing.sections.includes(cover.section)) existing.sections.push(cover.section);
      if (!subjects.includes(cover.subject)) subjects.push(cover.subject);
    }
  }
  return { teaching, subjects };
}

/** Today's periods for the teacher: their own (or, on leave, who covers them) plus classes they cover. */
export async function mySchedule(userId: string) {
  const teacher = await findTeacherByUserId(userId);
  if (!teacher) return { classes: [] };

  // Today in India — the same YYYY-MM-DD the Attendance page defaults to and saves under.
  const dateISO = collegeDateISO();
  const today = new Date(dateISO);

  const [ownEntries, onLeave, coverDocs] = await Promise.all([
    getTeacherClasses(teacher, weekdayIndex(dateISO)),
    isOnApprovedLeave(teacher._id, today),
    substitutionsOn(teacher._id, today, "either"),
  ]);
  const teacherNames = await teacherNamesById(coverDocs.flatMap((cover) => [cover.originalTeacherId, cover.substituteTeacherId]));

  const coversMine = coverDocs.filter((cover) => cover.substituteTeacherId.equals(teacher._id));
  const coveredByPeriod = new Map(coverDocs.filter((cover) => cover.originalTeacherId.equals(teacher._id)).map((cover) => [cover.period, cover]));

  const coverEntries = coversMine.map((cover) => ({
    subject: cover.subject,
    period: cover.period,
    time: cover.time,
    room: cover.room,
    branch: cover.branch,
    semester: cover.semester,
    section: cover.section,
  }));
  const takenKeys = await getAttendanceTakenClassKeys([...ownEntries, ...coverEntries], dateISO);

  const toRow = (
    entry: (typeof coverEntries)[number],
    extra: { status: "own" | "covering" | "on_leave"; coveringFor?: string; coveredBy?: string | null }
  ) => ({
    subject: entry.subject,
    period: entry.period,
    time: entry.time,
    room: entry.room,
    branch: entry.branch,
    // The timetable stores the class year in its `semester` field.
    year: entry.semester,
    section: entry.section,
    attendanceTaken: takenKeys.has(classKey(entry)),
    ...extra,
  });

  const classes = [
    ...ownEntries.map((entry) => {
      if (!onLeave) return toRow(entry, { status: "own" });
      const cover = coveredByPeriod.get(entry.period);
      return toRow(entry, { status: "on_leave", coveredBy: cover ? teacherNames.get(cover.substituteTeacherId.toString()) ?? null : null });
    }),
    ...coverEntries.map((entry, index) =>
      toRow(entry, { status: "covering", coveringFor: teacherNames.get(coversMine[index].originalTeacherId.toString()) ?? "a colleague" })
    ),
  ].sort((a, b) => a.period - b.period);

  return { classes, onLeave };
}

export async function myStats(userId: string) {
  const teacher = await requireTeacherProfile(userId);
  const teaching = teacher.teaching ?? [];
  const [studentCount, pendingAssignments, openQueries] = await Promise.all([
    countStudentsInClasses(teaching),
    countUpcomingTestsBy(userId, new Date(collegeDateISO())),
    countOpenQueriesFor(userId),
  ]);
  return {
    studentCount,
    pendingAssignments,
    openQueries,
    sectionCount: teaching.reduce((total, assignment) => total + assignment.sections.length, 0),
    classCount: teaching.length,
    teaching,
  };
}

/** A teacher's subjects and weekly classes, for the admin's timetable editor. */
export async function teacherTimetable(teacherId: string) {
  const teacher = await findTeacherById(teacherId);
  if (!teacher) throw notFound("Teacher not found");
  const [classes, subjects] = await Promise.all([getTeacherClasses(teacher), subjectNamesFor(teacher)]);
  return { teaching: teacher.teaching, subjects, classes };
}
