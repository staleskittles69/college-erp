import { describe, expect, it } from "vitest";
import { SignJWT } from "jose";
import { signToken, verifyToken } from "./jwt";

const SECRET = "test-secret-not-used-in-production";
const USER_ID = "64b000000000000000000001";
const claims = { userId: USER_ID, role: "student" as const, sid: "session-abc" };

function craft(payload: Record<string, unknown>, options: { secret?: string; issuer?: string; audience?: string; exp?: number } = {}) {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(options.issuer ?? "college-erp")
    .setAudience(options.audience ?? "college-erp-web")
    .setExpirationTime(options.exp ?? Math.floor(Date.now() / 1000) + 60)
    .sign(new TextEncoder().encode(options.secret ?? SECRET));
}

describe("signToken / verifyToken", () => {
  it("round-trips a token", async () => {
    expect(await verifyToken(await signToken(claims, 60))).toEqual(claims);
  });

  it("keeps the must-change-password flag", async () => {
    expect(await verifyToken(await signToken({ ...claims, pwc: true }, 60))).toEqual({ ...claims, pwc: true });
  });

  it("rejects a token signed with a different secret", async () => {
    expect(await verifyToken(await craft(claims, { secret: "some-other-secret" }))).toBeNull();
  });

  it("rejects an unsigned (alg: none) token", async () => {
    const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
    const body = Buffer.from(JSON.stringify({ ...claims, role: "admin", iss: "college-erp", aud: "college-erp-web" })).toString("base64url");
    expect(await verifyToken(`${header}.${body}.`)).toBeNull();
  });

  it("rejects the wrong audience or issuer", async () => {
    expect(await verifyToken(await craft(claims, { audience: "other-app" }))).toBeNull();
    expect(await verifyToken(await craft(claims, { issuer: "someone-else" }))).toBeNull();
  });

  it("rejects an expired token", async () => {
    expect(await verifyToken(await craft(claims, { exp: Math.floor(Date.now() / 1000) - 10 }))).toBeNull();
  });

  it("rejects old-style tokens with no session id, unknown roles and bad user ids", async () => {
    expect(await verifyToken(await craft({ userId: USER_ID, role: "admin" }))).toBeNull();
    expect(await verifyToken(await craft({ ...claims, role: "superuser" }))).toBeNull();
    expect(await verifyToken(await craft({ ...claims, userId: "not-an-id" }))).toBeNull();
  });

  it("accepts tokens issued before the switch from jsonwebtoken (same alg, issuer, audience)", async () => {
    // jsonwebtoken wrote iat/exp/iss/aud the same way; a token crafted like that still verifies.
    expect(await verifyToken(await craft({ ...claims, iat: Math.floor(Date.now() / 1000) }))).toEqual(claims);
  });
});
