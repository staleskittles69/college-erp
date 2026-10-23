import mongoose from "mongoose";
import User from "@/models/User";
import type { Role } from "@/lib/authConfig";

// Small lookups on the User collection that many domains need (names for notifications and
// audit text, everyone with a role for broadcast notifications).

export async function userName(userId: string, fallback = "Unknown"): Promise<string> {
  const user = await User.findById(userId).select("name").lean<{ name?: string }>();
  return user?.name ?? fallback;
}

export async function userIdsWithRole(role: Role): Promise<string[]> {
  const users = await User.find({ role }).select("_id").lean<Array<{ _id: mongoose.Types.ObjectId }>>();
  return users.map((user) => user._id.toString());
}

export function findUserBasics(userId: string) {
  return User.findById(userId).select("name role branch year section email").lean<{
    _id: mongoose.Types.ObjectId;
    name: string;
    role: Role;
    email?: string;
    branch?: string;
    year?: number;
    section?: string;
  }>();
}
