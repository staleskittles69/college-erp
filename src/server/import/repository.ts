import mongoose from "mongoose";
import User from "@/models/User";

interface ImportedUser {
  _id: mongoose.Types.ObjectId;
  email?: string;
  mustChangePassword: boolean;
  createdAt: Date;
}

export function findImported(importKey: string, role: "student" | "teacher" | "parent") {
  return User.findOne({ importKey, role }).select("email mustChangePassword createdAt").lean<ImportedUser>();
}

/** Removes a login whose student or teacher profile was never saved. */
export async function deleteUnfinished(userId: string) {
  await User.deleteOne({ _id: userId });
}

export async function loginsByEmail(emails: string[]): Promise<Map<string, { name: string; role: string }>> {
  const wanted = [...new Set(emails.filter(Boolean))];
  if (wanted.length === 0) return new Map();
  const users = await User.find({ email: { $in: wanted } }).select("email name role").lean<{ email: string; name: string; role: string }[]>();
  return new Map(users.map((user) => [user.email, { name: user.name, role: user.role }]));
}

/** Everyone in these classes, in any section. */
export function studentsInClasses(classes: { branch: string; year: number }[]) {
  const unique = [...new Map(classes.map((cls) => [`${cls.branch}|${cls.year}`, cls])).values()];
  if (unique.length === 0) return Promise.resolve([]);
  return User.find({ role: "student", $or: unique })
    .select("name branch year section")
    .lean<{ name: string; branch: string; year: number; section: string }[]>();
}
