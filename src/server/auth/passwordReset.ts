// Forgotten passwords. Staff and parents get an emailed link. Students have no real email address, so
// their request goes on a list for the admins, and so does anyone's when email isn't set up.
import crypto from "crypto";
import { NextRequest } from "next/server";
import type { JwtPayload } from "@/lib/jwt";
import { ROLES, Role } from "@/lib/authConfig";
import { generateRandomPassword, hashPassword, validatePasswordStrength } from "@/lib/auth";
import { isDemoAccount, IS_DEMO } from "@/lib/demoAccounts";
import { appUrl, emailConfigured, sendEmail } from "@/lib/email";
import { reportError } from "@/lib/reportError";
import PasswordRequest from "@/models/PasswordRequest";
import PasswordReset, { IPasswordReset } from "@/models/PasswordReset";
import User, { IUser } from "@/models/User";
import { BRAND } from "@/shared/branding";
import { logAudit } from "@/server/audit/log";
import { badRequest, forbidden, HttpError, notFound } from "@/server/http/errors";
import { clearLoginFailures, clientIp, hitWriteLimit, loginBuckets, UNKNOWN_IP } from "@/server/http/rateLimit";
import { notifyUsers } from "@/server/notifications/notify";
import { userIdsWithRole } from "@/server/users/repository";
import { refuseIfDemoEmail } from "./demo";
import { logAuthEvent } from "./events";
import { findUserByEmail, findUserById } from "./repository";
import { loginEmail } from "./service";
import { endAllSessions } from "./sessions";

const LINK_MINUTES = 60;
const LINK_DEAD = "This link has expired or was already used. Please ask for a new one.";
/** Every reply takes at least this long, so the time it takes doesn't tell a real account from a made-up one. */
const MIN_REPLY_MS = process.env.NODE_ENV === "test" ? 0 : 1500;

const OFFICE_ROLES: readonly Role[] = ["admin", "accountant"];

const sha256 = (text: string) => crypto.createHash("sha256").update(text).digest("hex");
const accountHash = (user: Pick<IUser, "email" | "password">) => sha256(`${user.email}|${user.password}`);
// Closed accounts ("former") and support visits have roles outside ROLES.
const canReset = (user: Pick<IUser, "role" | "email">) => (ROLES as readonly string[]).includes(user.role) && !isDemoAccount(user.email);

async function emailLink(user: IUser): Promise<boolean> {
  if (!user.email || !emailConfigured()) return false;
  const token = crypto.randomBytes(32).toString("base64url");
  await PasswordReset.deleteMany({ userId: user._id });
  await PasswordReset.create({
    tokenHash: sha256(token),
    userId: user._id,
    accountHash: accountHash(user),
    expiresAt: new Date(Date.now() + LINK_MINUTES * 60 * 1000),
  });
  return sendEmail({
    to: user.email,
    subject: `Reset your ${BRAND.name} password`,
    // After a "#", so browsers never send the secret to a server where it could end up in a log.
    text: `Hello ${user.name},\n\nSomeone asked to reset your ${BRAND.name} password. To choose a new one, open this link within ${LINK_MINUTES} minutes:\n\n${appUrl(`/reset-password#${token}`)}\n\nIf this wasn't you, ignore this email. Your password stays the same.\n`,
  });
}

async function askAdmins(user: IUser) {
  const before = await PasswordRequest.findOneAndUpdate({ userId: user._id }, { $set: { requestedAt: new Date() } }, { upsert: true });
  if (before) return; // already on the list, so the admins have been told
  await notifyUsers({
    recipientUserIds: (await userIdsWithRole("admin")).map(String),
    actorUserId: user._id.toString(),
    actorName: user.name,
    type: "password_request",
    title: "Password request",
    preview: `${user.name} forgot their password.`,
    link: "/admin/settings",
  });
}

async function handleRequest(identifier: string) {
  const email = loginEmail(identifier);
  // Stops someone filling a person's inbox. Silent, and counted for made-up accounts too.
  if ((await hitWriteLimit("resetAccount", sha256(email))) > 0) return;
  const user = await findUserByEmail(email);
  if (!user || !canReset(user)) return;
  if (user.role !== "student" && (await emailLink(user))) return;
  await askAdmins(user);
}

/** Always answers the same way, whether or not the account exists. */
export async function requestReset(request: NextRequest, identifier: string) {
  const ip = clientIp(request);
  if (ip !== UNKNOWN_IP) {
    const waitMs = await hitWriteLimit("resetIp", ip);
    if (waitMs > 0) throw new HttpError(429, "Too many requests. Please try again later.", {}, { "Retry-After": String(Math.ceil(waitMs / 1000)) });
  }
  await Promise.all([
    handleRequest(identifier).catch((error) => reportError("Password reset request failed", error)),
    new Promise((resolve) => setTimeout(resolve, MIN_REPLY_MS)),
  ]);
  return { success: true };
}

/** Uses an emailed link: sets the new password once and signs the person out everywhere. */
export async function resetWithLink(request: NextRequest, token: string, newPassword: string) {
  const live = { tokenHash: sha256(token), expiresAt: { $gt: new Date() } };
  const link = await PasswordReset.findOne(live).lean<IPasswordReset>();
  const user = link && (await findUserById(link.userId.toString()));
  if (!user || !canReset(user) || accountHash(user) !== link.accountHash) throw badRequest(LINK_DEAD);

  // Checked before the link is used up, so a weak password doesn't cost them the link.
  const weak = validatePasswordStrength(newPassword, [user.email ?? "", user.name ?? ""]);
  if (weak) throw badRequest(weak);
  if (!(await PasswordReset.findOneAndDelete(live))) throw badRequest(LINK_DEAD);

  user.password = await hashPassword(newPassword);
  user.mustChangePassword = false;
  user.passwordChangedAt = new Date();
  await user.save();

  const userId = user._id.toString();
  await endAllSessions(userId);
  await PasswordRequest.deleteOne({ userId });
  // They proved who they are, so earlier wrong guesses no longer keep them out.
  await clearLoginFailures(loginBuckets(clientIp(request), user.email!));
  await logAuthEvent(request, { type: "password_reset_by_email", userId, userName: user.name, role: user.role });
  return { success: true };
}

export async function listRequests() {
  const requests = await PasswordRequest.find().sort({ requestedAt: 1 }).populate("userId", "name email role").lean<
    { userId: Pick<IUser, "_id" | "name" | "email" | "role"> | null; requestedAt: Date }[]
  >();
  return requests.flatMap(({ userId: user, requestedAt }) =>
    user ? [{ userId: user._id.toString(), name: user.name, login: user.email ?? "", role: user.role, requestedAt }] : [],
  );
}

export async function dismissRequest(userId: string) {
  await PasswordRequest.deleteOne({ userId });
  return { success: true };
}

/** An admin gives someone a new one-time password. It is shown once and never stored. */
export async function resetByAdmin(request: NextRequest, actor: JwtPayload, userId: string) {
  if (userId === actor.userId) throw badRequest("Use Change Password for your own account");
  const user = await findUserById(userId);
  if (!user || !(ROLES as readonly string[]).includes(user.role)) throw notFound("Login not found");
  refuseIfDemoEmail(user.email);
  if (IS_DEMO && OFFICE_ROLES.includes(user.role)) throw forbidden("Office logins can't be changed on the demo site");

  const plainPassword = generateRandomPassword();
  await User.updateOne(
    { _id: userId },
    { password: await hashPassword(plainPassword), mustChangePassword: true, failedLoginAttempts: 0, lockUntil: null },
  );
  await endAllSessions(userId);
  await PasswordRequest.deleteOne({ userId });
  await logAuthEvent(request, { type: "password_reset_by_admin", userId, userName: user.name, role: user.role });
  await logAudit(actor, "update", "User", `Reset the password of ${user.name} (${user.role})`, userId);
  return { plainPassword };
}
