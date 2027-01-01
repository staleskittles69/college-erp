import mongoose from "mongoose";
import Teacher, { ITeacher } from "@/models/Teacher";
import User from "@/models/User";
import Subject from "@/models/Subject";
import Substitution, { ISubstitution } from "@/models/Substitution";
import AuditLog from "@/models/AuditLog";
import { toIdString } from "@/lib/utils";

// A teacher is two documents: User (login, name, email) and Teacher (department, classes).
// The name is stored on both; updateTeacherName() keeps them in step.

type TeacherWithEmail = ITeacher & { userId: { _id: mongoose.Types.ObjectId; email?: string } | null };

export function serializeTeacher(teacher: TeacherWithEmail) {
  return {
    id: teacher._id.toString(),
    name: teacher.name,
    email: teacher.userId?.email ?? "",
    department: teacher.department,
    teaching: teacher.teaching ?? [],
  };
}

export function findTeacherById(id: string) {
  return Teacher.findById(id).lean<ITeacher>();
}

export function findTeacherByUserId(userId: string) {
  return Teacher.findOne({ userId }).lean<ITeacher>();
}

export async function listTeachers(department?: string) {
  const teachers = await Teacher.find(department ? { department } : {})
    .populate("userId", "email")
    .sort({ name: 1 })
    .lean<TeacherWithEmail[]>();
  return teachers.map(serializeTeacher);
}

export async function findTeacherWithEmail(id: string) {
  const teacher = await Teacher.findById(id).populate("userId", "email").lean<TeacherWithEmail>();
  return teacher ? serializeTeacher(teacher) : null;
}

export function emailTaken(email: string) {
  return User.exists({ email }).then(Boolean);
}

export async function createTeacherAccount(input: { name: string; email: string; passwordHash: string; department: string; importKey?: string }) {
  const user = await User.create({
    name: input.name,
    email: input.email,
    password: input.passwordHash,
    role: "teacher",
    // An admin chose (or generated) this password, so the teacher replaces it on first login.
    mustChangePassword: true,
    ...(input.importKey && { importKey: input.importKey }),
  });
  const teacher = await Teacher.create({
    userId: user._id,
    name: input.name,
    employeeId: `EMP${Date.now()}`,
    department: input.department,
    teaching: [],
  });
  return { user, teacher };
}

export async function updateTeacher(
  id: string,
  changes: { name?: string; department?: string; teaching?: ITeacher["teaching"] }
) {
  const teacher = await Teacher.findByIdAndUpdate(id, changes, { returnDocument: "after" }).lean<ITeacher>();
  if (teacher && changes.name) await User.updateOne({ _id: teacher.userId }, { name: changes.name });
  return teacher;
}

export function resetTeacherPassword(userId: mongoose.Types.ObjectId, passwordHash: string) {
  return User.findByIdAndUpdate(userId, { password: passwordHash, mustChangePassword: true, failedLoginAttempts: 0, lockUntil: null });
}

/** Removes the teacher's accounts and takes them off every subject. */
export async function deleteTeacherAccount(teacher: Pick<ITeacher, "_id" | "userId">) {
  await Subject.updateMany({ teacherIds: teacher._id }, { $pull: { teacherIds: teacher._id } });
  await User.findByIdAndDelete(teacher.userId);
  await Teacher.findByIdAndDelete(teacher._id);
}

/** Names of the subjects this teacher is assigned to in their department. */
export async function subjectNamesFor(teacher: Pick<ITeacher, "_id" | "department">) {
  const subjects = await Subject.find({ department: teacher.department, teacherIds: teacher._id }).select("name").sort({ name: 1 }).lean();
  return subjects.map((subject) => subject.name as string);
}

export function substitutionsOn(teacherId: mongoose.Types.ObjectId, date: Date, role: "substitute" | "either") {
  const filter =
    role === "substitute"
      ? { substituteTeacherId: teacherId, date }
      : { $or: [{ substituteTeacherId: teacherId }, { originalTeacherId: teacherId }], date };
  return Substitution.find(filter).lean<ISubstitution[]>();
}

export async function teacherNamesById(ids: mongoose.Types.ObjectId[]) {
  const teachers = await Teacher.find({ _id: { $in: ids } }).select("name").lean<Array<{ _id: mongoose.Types.ObjectId; name: string }>>();
  return new Map(teachers.map((teacher) => [teacher._id.toString(), teacher.name]));
}

/** userId + name of every teacher, for the forum @mention autocomplete. */
export async function teacherDirectory() {
  const teachers = await Teacher.find({}).select("name userId").sort({ name: 1 }).lean<{ userId: mongoose.Types.ObjectId; name: string }[]>();
  return teachers.map((teacher) => ({ userId: teacher.userId.toString(), name: teacher.name }));
}

/** Every admin and teacher except `exceptUserId`, for the "new conversation" picker. */
export async function staffDirectory(exceptUserId: string) {
  const staff = await User.find({ role: { $in: ["admin", "teacher"] }, _id: { $ne: exceptUserId } })
    .select("name role")
    .sort({ name: 1 })
    .lean<{ _id: unknown; name: string; role: "admin" | "teacher" }[]>();
  return staff.map((user) => ({ userId: toIdString(user._id), name: user.name, role: user.role }));
}

export async function recentActivity(userId: string, limit = 8) {
  const logs = await AuditLog.find({ actorId: userId }).sort({ createdAt: -1 }).limit(limit).lean();
  return logs.map((log) => ({
    _id: toIdString(log._id),
    action: log.action,
    entityType: log.entityType,
    description: log.description,
    createdAt: log.createdAt,
  }));
}

export function findUserNameEmail(userId: string) {
  return User.findById(userId).select("name email").lean<{ name: string; email?: string }>();
}
