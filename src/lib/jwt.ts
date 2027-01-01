import { SignJWT, jwtVerify } from "jose";
import { JWT_ALGORITHM, JWT_AUDIENCE, JWT_ISSUER, ROLES, Role } from "./authConfig";

// Login tokens, for both proxy.ts and the API routes. A valid signature isn't enough on its own — API routes also check the
// Session in the database (server/auth/request.ts → getAuth).

export type JwtPayload = {
  userId: string;
  role: Role;
  // Session id — the login is only valid while this Session document exists.
  sid: string;
  // Set while the user must pick a new password before using the portal.
  pwc?: boolean;
};

// Read on first use, not when the file loads, so a build doesn't need the secret.
function secret(): Uint8Array {
  if (!process.env.JWT_SECRET) throw new Error("JWT_SECRET not set");
  return new TextEncoder().encode(process.env.JWT_SECRET);
}

export function isJwtPayload(value: unknown): value is JwtPayload {
  if (!value || typeof value !== "object") return false;
  const claims = value as Record<string, unknown>;
  return (
    typeof claims.userId === "string" &&
    /^[a-f0-9]{24}$/i.test(claims.userId) &&
    typeof claims.sid === "string" &&
    claims.sid.length > 0 &&
    typeof claims.role === "string" &&
    (ROLES as readonly string[]).includes(claims.role) &&
    (claims.pwc === undefined || typeof claims.pwc === "boolean")
  );
}

export async function signToken(payload: JwtPayload, expiresInSeconds: number): Promise<string> {
  const claims: JwtPayload = { userId: payload.userId, role: payload.role, sid: payload.sid };
  if (payload.pwc) claims.pwc = true;
  return new SignJWT(claims)
    .setProtectedHeader({ alg: JWT_ALGORITHM, typ: "JWT" })
    .setIssuer(JWT_ISSUER)
    .setAudience(JWT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + expiresInSeconds)
    .sign(secret());
}

/** Checks the signature, algorithm, issuer, audience, expiry and shape. Not the session itself. */
export async function verifyToken(token: string): Promise<JwtPayload | null> {
  const key = secret(); // outside the try: a missing secret is a setup mistake, not a bad token
  try {
    const { payload } = await jwtVerify(token, key, { algorithms: [JWT_ALGORITHM], issuer: JWT_ISSUER, audience: JWT_AUDIENCE });
    if (!isJwtPayload(payload)) return null;
    const { userId, role, sid, pwc } = payload;
    return pwc ? { userId, role, sid, pwc } : { userId, role, sid };
  } catch {
    return null;
  }
}
