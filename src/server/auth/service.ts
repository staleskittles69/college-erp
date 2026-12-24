import { NextRequest } from "next/server";
import { comparePassword, compareAgainstDummy, hashPassword, needsRehash, validatePasswordStrength } from "@/lib/auth";
import { checkLoginRateLimit, clearLoginFailures, clientIp, loginBuckets, recordLoginFailure, Bucket } from "@/server/http/rateLimit";
import { HttpError, badRequest, notFound } from "@/server/http/errors";
import { LOGIN_EMAIL_DOMAIN, TERMS } from "@/shared/institution";
import { refuseIfDemoEmail } from "./demo";
import { logAuthEvent } from "./events";
import { endAllSessions, endSession } from "./sessions";
import { findUserByEmail, findUserById } from "./repository";

export const INVALID_CREDENTIALS = "Invalid roll number/email or password";
// Students log in with a bare roll number (e.g. 25CSE00001); staff use their full email.

/** What someone typed in the login box → the email the account is stored under. */
export function loginEmail(identifier: string): string {
  const normalized = identifier.trim().toLowerCase();
  return normalized.includes("@") ? normalized : `${normalized}@${LOGIN_EMAIL_DOMAIN}`;
}

async function throwIfRateLimited(buckets: Bucket[], onBlocked?: () => Promise<void>) {
  const waitMs = await checkLoginRateLimit(buckets);
  if (waitMs <= 0) return;
  await onBlocked?.();
  const minutes = Math.ceil(waitMs / 60000);
  throw new HttpError(
    429,
    `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`,
    {},
    { "Retry-After": String(Math.ceil(waitMs / 1000)) }
  );
}

/** Checks a login attempt (with rate limiting and audit events) and returns the user on success. */
export async function authenticate(request: NextRequest, identifier: string, password: string) {
  if (identifier.length > 254 || password.length > 128) throw new HttpError(401, INVALID_CREDENTIALS);

  const email = loginEmail(identifier);
  const buckets = loginBuckets(clientIp(request), email);
  await throwIfRateLimited(buckets, () => logAuthEvent(request, { type: "login_blocked", identifier: email }));

  const user = await findUserByEmail(email);
  // Unknown accounts still pay for a bcrypt compare, so timing doesn't reveal which exist.
  const passwordMatch = user?.password ? await comparePassword(password, user.password) : await compareAgainstDummy(password);

  if (!user || !passwordMatch) {
    await recordLoginFailure(buckets);
    await logAuthEvent(request, {
      type: "login_failed",
      identifier: email,
      userId: user?._id.toString(),
      userName: user?.name,
      role: user?.role,
    });
    throw new HttpError(401, INVALID_CREDENTIALS);
  }

  await clearLoginFailures(buckets);
  // Only said after the right password, so it doesn't reveal which accounts exist.
  if (user.role === "former") throw new HttpError(403, `This account is closed because you have left the ${TERMS.institution}.`);
  if (needsRehash(user.password)) {
    user.password = await hashPassword(password);
    await user.save();
  }
  return user;
}

/**
 * Verifies the current password (counting wrong guesses like failed logins, so a stolen session
 * can't brute-force it), stores the new one and ends every session of this user. The caller
 * starts a fresh session for the device that made the change.
 */
export async function changePassword(
  request: NextRequest,
  actor: { userId: string; sid: string },
  currentPassword: string,
  newPassword: string
) {
  const user = await findUserById(actor.userId);
  if (!user) throw notFound("User not found");
  refuseIfDemoEmail(user.email);

  const buckets = loginBuckets(clientIp(request), user.email ?? actor.userId);
  await throwIfRateLimited(buckets);

  if (!(await comparePassword(currentPassword, user.password))) {
    await recordLoginFailure(buckets);
    throw badRequest("Current password is incorrect");
  }
  await clearLoginFailures(buckets);

  if (newPassword === currentPassword) throw badRequest("New password must be different from the current one");
  const passwordError = validatePasswordStrength(newPassword, [user.email ?? "", user.name ?? ""]);
  if (passwordError) throw badRequest(passwordError);

  user.password = await hashPassword(newPassword);
  user.mustChangePassword = false;
  user.passwordChangedAt = new Date();
  await user.save();

  await endAllSessions(actor.userId, actor.sid);
  await endSession(actor.sid);
  await logAuthEvent(request, { type: "password_changed", userId: actor.userId, userName: user.name, role: user.role });
  return user;
}
