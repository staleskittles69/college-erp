import { NextRequest } from "next/server";
import connectDB from "@/lib/db";
import Session from "@/models/Session";
import User from "@/models/User";
import { verifyToken, JwtPayload } from "@/lib/jwt";
import { AUTH_COOKIE, ROLES, Role } from "@/lib/authConfig";
import { reportError } from "@/lib/reportError";
import { currentConsent } from "@/server/platform/support";

// lastSeenAt is only refreshed this often, so normal browsing doesn't write on every request.
const LAST_SEEN_REFRESH_MS = 5 * 60 * 1000;

const isRole = (role: string): role is Role => (ROLES as readonly string[]).includes(role);

export function getToken(request: NextRequest): string | null {
  const tokenCookie = request.cookies.get(AUTH_COOKIE);
  if (tokenCookie?.value) return tokenCookie.value;
  const authHeader = request.headers.get("authorization");
  if (authHeader?.startsWith("Bearer ")) return authHeader.slice(7);
  return null;
}

interface SessionDoc {
  _id: string;
  userId: { toString(): string };
  support?: boolean;
  createdAt: Date;
  expiresAt: Date;
  lastSeenAt: Date;
}

/** Who is making a request. */
export interface Auth extends JwtPayload {
  /** Set during a support visit: `role` is "admin", but route() refuses every change. */
  supportEndsAt?: Date;
}

interface UserDoc {
  role: Role | "former" | "support";
  mustChangePassword?: boolean;
}

/**
 * Returns who is making the request, or null if they aren't logged in.
 *
 * Besides checking the token's signature it confirms, in the database, that the login
 * (Session) hasn't been ended by logout / a password change, and that the user still
 * exists. The role returned is the user's current role from the database.
 *
 * Users who must change their password get null everywhere except the few routes that
 * pass `allowPendingPasswordChange` (change-password, logout, me).
 */
export async function getAuth(
  request: NextRequest,
  options: { allowPendingPasswordChange?: boolean } = {}
): Promise<Auth | null> {
  const token = getToken(request);
  if (!token) return null;
  const claims = await verifyToken(token);
  if (!claims) return null;

  try {
    await connectDB();
    const [session, user] = await Promise.all([
      Session.findById(claims.sid).lean<SessionDoc>(),
      User.findById(claims.userId).select("role mustChangePassword").lean<UserDoc>(),
    ]);

    const now = Date.now();
    if (!session || !user) return null;
    if (session.userId.toString() !== claims.userId) return null;
    if (session.expiresAt.getTime() <= now) return null;
    let role: Role;
    if (session.support) {
      // Only the support account, and only under the permission the visit started with.
      const consent = user.role === "support" ? await currentConsent() : null;
      if (!consent || session.createdAt < consent.allowedFrom) return null;
      role = "admin";
    } else {
      if (!isRole(user.role)) return null; // e.g. a student who has left
      role = user.role;
    }
    if (user.mustChangePassword && !options.allowPendingPasswordChange) return null;

    if (now - session.lastSeenAt.getTime() > LAST_SEEN_REFRESH_MS) {
      Session.updateOne({ _id: claims.sid }, { lastSeenAt: new Date(now) }).catch(() => {});
    }

    const result: Auth = { userId: claims.userId, role, sid: claims.sid };
    if (session.support) result.supportEndsAt = session.expiresAt;
    if (user.mustChangePassword) result.pwc = true;
    return result;
  } catch (error) {
    reportError("getAuth session check failed", error);
    return null;
  }
}
