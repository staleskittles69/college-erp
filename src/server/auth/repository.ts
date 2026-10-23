import User, { IUser } from "@/models/User";

export function findUserByEmail(email: string) {
  return User.findOne({ email });
}

export function findUserById(userId: string) {
  return User.findById(userId);
}

export function findProfile(userId: string) {
  return User.findById(userId).select("email role name mustChangePassword").lean<Pick<IUser, "_id" | "email" | "role" | "name" | "mustChangePassword">>();
}
