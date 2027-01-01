import type { NextRequest } from "next/server";
import { generateRandomPassword, hashPassword } from "@/lib/auth";
import type { JwtPayload } from "@/lib/jwt";
import { logAudit } from "@/server/audit/log";
import { refuseIfDemoUser } from "@/server/auth/demo";
import { logAuthEvent } from "@/server/auth/events";
import { endAllSessions } from "@/server/auth/sessions";
import { badRequest, conflict, notFound } from "@/server/http/errors";
import { findStudentUser } from "@/server/students/repository";
import { findUserBasics } from "@/server/users/repository";
import {
  Child,
  childrenOf,
  createParentAccount,
  findLoginByEmail,
  isParentOf,
  linkChild,
  parentsOfStudent,
  resetPassword,
  unlinkChild,
} from "./repository";

/** Every parent request for a child's records goes through here. An unlinked child looks the same as a missing one. */
export async function requireChild(parentUserId: string, childId: string): Promise<Child> {
  const child = (await childrenOf(parentUserId)).find((entry) => entry.id === childId);
  if (!child) throw notFound("Student not found");
  return child;
}

async function requireStudent(studentUserId: string) {
  const student = await findStudentUser(studentUserId);
  if (!student || student.role !== "student") throw notFound("Student not found");
  return student;
}

export async function listParents(studentUserId: string) {
  await requireStudent(studentUserId);
  return parentsOfStudent(studentUserId);
}

/**
 * Gives a student's parent a login. If the email already belongs to a parent (a brother or sister is
 * enrolled), the admin has to confirm with `linkExisting`, so a mistyped email can't quietly show
 * this child's records to another family.
 */
export async function addParent(
  actor: JwtPayload,
  input: { studentId: string; name: string; email: string; phone: string; linkExisting: boolean; importKey?: string },
) {
  const student = await requireStudent(input.studentId);
  const email = input.email.trim().toLowerCase();
  const existing = await findLoginByEmail(email);

  if (existing) {
    if (existing.role !== "parent") throw badRequest("That email is already used by a staff or student login");
    const parentId = existing._id.toString();
    if (await isParentOf(parentId, input.studentId)) throw badRequest(`${existing.name} is already linked to this student`);
    if (!input.linkExisting) {
      throw conflict(`${existing.name} already has a parent login with this email. Check it's the same person, then link them.`);
    }
    await linkChild(parentId, input.studentId);
    await logAudit(actor, "update", "Parent", `Linked parent ${existing.name} to ${student.name}`, parentId);
    return { id: parentId, name: existing.name, email, linked: true };
  }

  const plainPassword = generateRandomPassword();
  const id = await createParentAccount({
    name: input.name,
    email,
    phone: input.phone,
    passwordHash: await hashPassword(plainPassword),
    childId: input.studentId,
    importKey: input.importKey,
  });
  await logAudit(actor, "create", "Parent", `Created parent login for ${input.name}, parent of ${student.name}`, id);
  return { id, name: input.name, email, linked: false, plainPassword };
}

async function requireLinkedParent(parentId: string, studentId: string) {
  if (!(await isParentOf(parentId, studentId))) throw notFound("Parent not found");
  await refuseIfDemoUser(parentId);
  return (await findUserBasics(parentId))?.name ?? "Parent";
}

export async function removeParent(actor: JwtPayload, input: { studentId: string; parentId: string }) {
  const name = await requireLinkedParent(input.parentId, input.studentId);
  const { loginsRemoved } = await unlinkChild(input.studentId, input.parentId);
  const student = await findStudentUser(input.studentId);
  await logAudit(
    actor,
    loginsRemoved ? "delete" : "update",
    "Parent",
    `Unlinked parent ${name} from ${student?.name ?? "a student"}${loginsRemoved ? " and removed their login" : ""}`,
    input.parentId,
  );
  return { success: true, loginRemoved: loginsRemoved > 0 };
}

export async function resetParentPassword(request: NextRequest, actor: JwtPayload, input: { studentId: string; parentId: string }) {
  const name = await requireLinkedParent(input.parentId, input.studentId);
  const plainPassword = generateRandomPassword();
  await resetPassword(input.parentId, await hashPassword(plainPassword));
  await endAllSessions(input.parentId);
  await logAuthEvent(request, { type: "password_reset_by_admin", userId: input.parentId, userName: name, role: "parent" });
  await logAudit(actor, "update", "Parent", `Reset the password of parent ${name}`, input.parentId);
  return { plainPassword };
}
