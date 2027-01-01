// Logins for the office: admins, who can do everything, and accountants, who only see the fees pages.
import type { JwtPayload } from "@/lib/jwt";
import { generateRandomPassword, hashPassword } from "@/lib/auth";
import { IS_DEMO } from "@/lib/demoAccounts";
import Notification from "@/models/Notification";
import PasswordRequest from "@/models/PasswordRequest";
import PushSubscription from "@/models/PushSubscription";
import User, { IUser } from "@/models/User";
import { logAudit } from "@/server/audit/log";
import { endAllSessions } from "@/server/auth/sessions";
import { badRequest, forbidden, notFound } from "@/server/http/errors";
import { removeUserFromGroupConversation } from "@/server/messaging/repository";

export const OFFICE_ROLES = ["admin", "accountant"] as const;
type OfficeRole = (typeof OFFICE_ROLES)[number];

// Anyone can log in to the demo as an admin, so they mustn't be able to lock out its owner.
function refuseOnDemo() {
  if (IS_DEMO) throw forbidden("Office logins can't be changed on the demo site");
}

export async function listOfficeLogins(actor: JwtPayload) {
  const users = await User.find({ role: { $in: OFFICE_ROLES } }).select("name email role").sort({ role: 1, name: 1 }).lean<IUser[]>();
  return users.map((user) => ({
    id: user._id.toString(),
    name: user.name,
    email: user.email ?? "",
    role: user.role as OfficeRole,
    isYou: user._id.toString() === actor.userId,
  }));
}

export async function addOfficeLogin(actor: JwtPayload, input: { name: string; email: string; role: OfficeRole }) {
  refuseOnDemo();
  if (await User.exists({ email: input.email })) throw badRequest("Email already registered");
  const plainPassword = generateRandomPassword();
  const user = await User.create({ ...input, password: await hashPassword(plainPassword), mustChangePassword: true });
  await logAudit(actor, "create", "User", `Created ${input.role} login for ${input.name}`, user._id.toString());
  return { id: user._id.toString(), plainPassword };
}

/** Nobody can remove their own login, so there is always an admin left. */
export async function removeOfficeLogin(actor: JwtPayload, id: string) {
  refuseOnDemo();
  if (id === actor.userId) throw badRequest("You can't remove your own login");
  const user = await User.findOneAndDelete({ _id: id, role: { $in: OFFICE_ROLES } }).lean<IUser>();
  if (!user) throw notFound("Login not found");
  await endAllSessions(id);
  await Promise.all([
    Notification.deleteMany({ recipientUserId: id }),
    PushSubscription.deleteMany({ userId: id }),
    PasswordRequest.deleteOne({ userId: id }),
    removeUserFromGroupConversation(id),
  ]);
  await logAudit(actor, "delete", "User", `Removed the ${user.role} login of ${user.name}`, id);
  return { success: true };
}
