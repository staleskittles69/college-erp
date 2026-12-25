import { createHash } from "crypto";
import { errors, importJWK, jwtVerify, JWTPayload } from "jose";
import PlatformNonce from "@/models/PlatformNonce";
import { HttpError } from "@/server/http/errors";

// Checks that a request really comes from the control panel. The panel signs each one with its private
// key; this copy only holds the public key, so it can check instructions but never create them.
// A signature covers one institution, one action and the exact body, lasts a minute and works once.

export const PLATFORM_ISSUER = "erp-control-panel";
export const PLATFORM_TOKEN_TYPE = "erp-platform+jwt";
const MAX_AGE_SECONDS = 60;
/** Allowed difference between the panel's clock and ours. */
const CLOCK_TOLERANCE_SECONDS = 10;
/** Longer than any instruction can stay valid. */
const NONCE_KEPT_MS = 5 * 60 * 1000;

export type PlatformAction = "status" | "config" | "support";

export const hashBody = (body: string) => createHash("sha256").update(body, "utf8").digest("hex");

const refused = (message = "Instruction refused") => new HttpError(401, message);

/** The current key, plus the next one while the panel's key is being replaced. */
const publicKeys = () =>
  [process.env.PLATFORM_PUBLIC_KEY, process.env.PLATFORM_NEXT_PUBLIC_KEY].map((key) => key?.trim()).filter((key): key is string => Boolean(key));

async function verifySignature(token: string, audience: string): Promise<JWTPayload> {
  for (const x of publicKeys()) {
    try {
      const key = await importJWK({ kty: "OKP", crv: "Ed25519", x }, "EdDSA");
      const { payload } = await jwtVerify(token, key, {
        algorithms: ["EdDSA"],
        typ: PLATFORM_TOKEN_TYPE,
        issuer: PLATFORM_ISSUER,
        audience,
        maxTokenAge: MAX_AGE_SECONDS,
        clockTolerance: CLOCK_TOLERANCE_SECONDS,
        requiredClaims: ["exp", "iat", "jti"],
      });
      return payload;
    } catch (error) {
      // These two are only reached once the signature is known to be right, so the panel can be told why.
      if (error instanceof errors.JWTExpired) throw refused("This instruction has expired. Check that both clocks are right.");
      if (error instanceof errors.JWTClaimValidationFailed && error.claim === "aud") {
        throw refused("This instruction is for a different institution");
      }
      // Anything else (wrong key, not a token): try the next key, then refuse.
    }
  }
  throw refused();
}

/** Throws 401 unless `token` is a fresh, unused instruction for this copy, this action and this body. Returns its claims. Needs connectDB(). */
export async function verifyInstruction(token: string, action: PlatformAction, body: string): Promise<JWTPayload> {
  const claims = await verifySignature(token, process.env.PLATFORM_INSTITUTION_ID!);
  if (claims.act !== action || claims.bodyHash !== hashBody(body)) throw refused();
  if (!claims.jti || claims.jti.length > 100) throw refused();

  try {
    await PlatformNonce.create({ _id: claims.jti, expiresAt: new Date(Date.now() + NONCE_KEPT_MS) });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) throw refused("This instruction was already used");
    throw error;
  }
  return claims;
}
