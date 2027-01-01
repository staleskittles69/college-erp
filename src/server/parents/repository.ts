import mongoose from "mongoose";
import Notification from "@/models/Notification";
import Parent from "@/models/Parent";
import PushSubscription from "@/models/PushSubscription";
import User from "@/models/User";
import { endAllSessions } from "@/server/auth/sessions";
import { moduleEnabled } from "@/server/platform/settings";
import { rollNumbersFor } from "@/server/students/repository";

// A parent is a User (role "parent") plus a Parent document listing the children they may see.

export interface Child {
  id: string;
  name: string;
  rollNo: string;
  branch: string;
  year: number;
  section: string;
}

export interface ParentSummary {
  id: string;
  name: string;
  email: string;
  phone: string;
}

/** The parent's children who are still enrolled. Read from the database every time, never from the login token. */
export async function childrenOf(parentUserId: string): Promise<Child[]> {
  const parent = await Parent.findOne({ userId: parentUserId }).select("children").lean();
  if (!parent?.children.length) return [];
  const users = await User.find({ _id: { $in: parent.children }, role: "student" })
    .select("name branch year section")
    .sort({ name: 1 })
    .lean<{ _id: mongoose.Types.ObjectId; name: string; branch: string; year: number; section: string }[]>();
  const rollNos = await rollNumbersFor(users.map((user) => user._id));
  return users.map((user) => ({
    id: user._id.toString(),
    name: user.name,
    rollNo: rollNos.get(user._id.toString()) ?? "",
    branch: user.branch,
    year: user.year,
    section: user.section,
  }));
}

export async function parentsOfStudent(studentUserId: string): Promise<ParentSummary[]> {
  const parents = await Parent.find({ children: studentUserId }).lean();
  const users = await User.find({ _id: { $in: parents.map((parent) => parent.userId) }, role: "parent" })
    .select("name email")
    .sort({ name: 1 })
    .lean<{ _id: mongoose.Types.ObjectId; name: string; email?: string }[]>();
  const phones = new Map(parents.map((parent) => [parent.userId.toString(), parent.phone ?? ""]));
  return users.map((user) => ({
    id: user._id.toString(),
    name: user.name,
    email: user.email ?? "",
    phone: phones.get(user._id.toString()) ?? "",
  }));
}

/** Student user id -> the logins of that student's parents. Empty when the parent portal is switched off. */
export async function parentIdsByStudent(studentUserIds: string[]): Promise<Map<string, string[]>> {
  const result = new Map<string, string[]>();
  if (studentUserIds.length === 0 || !(await moduleEnabled("parents"))) return result;
  const wanted = new Set(studentUserIds);
  const parents = await Parent.find({ children: { $in: studentUserIds } }).select("userId children").lean();
  for (const parent of parents) {
    for (const child of parent.children.map(String)) {
      if (wanted.has(child)) result.set(child, [...(result.get(child) ?? []), parent.userId.toString()]);
    }
  }
  return result;
}

export function findLoginByEmail(email: string) {
  return User.findOne({ email }).select("name role").lean<{ _id: mongoose.Types.ObjectId; name: string; role: string } | null>();
}

export async function isParentOf(parentUserId: string, studentUserId: string): Promise<boolean> {
  return Boolean(await Parent.exists({ userId: parentUserId, children: studentUserId }));
}

export async function createParentAccount(input: { name: string; email: string; phone: string; passwordHash: string; childId: string; importKey?: string }) {
  const user = await User.create({
    name: input.name,
    email: input.email,
    password: input.passwordHash,
    role: "parent",
    mustChangePassword: true,
    ...(input.importKey && { importKey: input.importKey }),
  });
  try {
    await Parent.create({ userId: user._id, phone: input.phone, children: [input.childId] });
  } catch (error) {
    await User.deleteOne({ _id: user._id });
    throw error;
  }
  return user._id.toString();
}

export async function linkChild(parentUserId: string, studentUserId: string) {
  await Parent.updateOne({ userId: parentUserId }, { $addToSet: { children: studentUserId } }, { upsert: true });
}

/** Takes the child off these parents, then removes any login left with no children to see. */
export async function unlinkChild(studentUserId: string, parentUserId?: string): Promise<{ loginsRemoved: number }> {
  const filter = parentUserId ? { userId: parentUserId, children: studentUserId } : { children: studentUserId };
  const affected = (await Parent.find(filter).select("userId").lean()).map((parent) => parent.userId);
  if (affected.length === 0) return { loginsRemoved: 0 };

  await Parent.updateMany({ userId: { $in: affected } }, { $pull: { children: studentUserId } });
  const empty = (await Parent.find({ userId: { $in: affected }, children: { $size: 0 } }).select("userId").lean()).map((parent) => parent.userId);
  for (const userId of empty) {
    await endAllSessions(userId.toString());
    await Promise.all([
      Parent.deleteOne({ userId }),
      User.deleteOne({ _id: userId, role: "parent" }),
      Notification.deleteMany({ recipientUserId: userId }),
      PushSubscription.deleteMany({ userId }),
    ]);
  }
  return { loginsRemoved: empty.length };
}

export async function resetPassword(parentUserId: string, passwordHash: string) {
  await User.updateOne(
    { _id: parentUserId, role: "parent" },
    { password: passwordHash, mustChangePassword: true, failedLoginAttempts: 0, lockUntil: null },
  );
}
