import { randomUUID } from "crypto";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { vi } from "vitest";
import { hashBody, PLATFORM_ISSUER, PLATFORM_TOKEN_TYPE } from "@/server/platform/instruction";

export const INSTITUTION_ID = "inst-1";

export async function makeKey() {
  const { publicKey, privateKey } = await generateKeyPair("EdDSA", { crv: "Ed25519" });
  return { privateKey, x: (await exportJWK(publicKey)).x! };
}
export type TestKey = Awaited<ReturnType<typeof makeKey>>;

/** Sets this copy up as one connected to the control panel. */
export function connectPlatform(key: TestKey) {
  vi.stubEnv("PLATFORM_INSTITUTION_ID", INSTITUTION_ID);
  vi.stubEnv("PLATFORM_PUBLIC_KEY", key.x);
}

/** Signs an instruction the way the control panel does. Overrides make bad ones. */
export function signInstruction(
  key: TestKey,
  { claims = {}, act, body = "", aud = INSTITUTION_ID, issuedAt = Math.floor(Date.now() / 1000), jti = randomUUID(), typ = PLATFORM_TOKEN_TYPE }: {
    claims?: Record<string, string>; act: string; body?: string; aud?: string; issuedAt?: number; jti?: string; typ?: string;
  }
) {
  return new SignJWT({ ...claims, act, bodyHash: hashBody(body) })
    .setProtectedHeader({ alg: "EdDSA", typ })
    .setIssuer(PLATFORM_ISSUER)
    .setAudience(aud)
    .setIssuedAt(issuedAt)
    .setExpirationTime(issuedAt + 60)
    .setJti(jti)
    .sign(key.privateKey);
}
