import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import { GATE_PASS_QR_SLICE_SECONDS } from "@/lib/gatePass";

// Server-only. The QR on a gate pass holds "GP1.<passId>.<slice>.<code>": the code is an HMAC of the
// pass id and the current 30-second time slice, keyed with a secret that only the server knows.
// Someone without the secret can't make a code that verifies, and a screenshot stops verifying
// within a minute. A gate scanner (not built yet) would check it with verifyGatePassCode().

const QR_PREFIX = "GP1";
const CODE_LENGTH = 16;

export function newGatePassSecret(): string {
  return randomBytes(32).toString("base64url");
}

export function currentSlice(now: Date): number {
  return Math.floor(now.getTime() / (GATE_PASS_QR_SLICE_SECONDS * 1000));
}

// When the given slice ends, i.e. when the QR should be replaced.
export function sliceEndsAt(slice: number): Date {
  return new Date((slice + 1) * GATE_PASS_QR_SLICE_SECONDS * 1000);
}

export function gatePassCode(secret: string, passId: string, slice: number): string {
  return createHmac("sha256", secret).update(`${passId}.${slice}`).digest("base64url").slice(0, CODE_LENGTH);
}

export function gatePassQrText(secret: string, passId: string, slice: number): string {
  return `${QR_PREFIX}.${passId}.${slice}.${gatePassCode(secret, passId, slice)}`;
}

export function parseGatePassQrText(text: string): { passId: string; slice: number; code: string } | null {
  const parts = text.trim().split(".");
  if (parts.length !== 4 || parts[0] !== QR_PREFIX) return null;
  const [, passId, sliceText, code] = parts;
  if (!/^[a-f0-9]{24}$/.test(passId) || !/^\d+$/.test(sliceText) || code.length !== CODE_LENGTH) return null;
  return { passId, slice: Number(sliceText), code };
}

// Accepts the current slice and the one either side of it, so a code shown just before it rotated
// (or a slightly-off phone clock) still works.
export function verifyGatePassCode(secret: string, passId: string, slice: number, code: string, now: Date): boolean {
  if (Math.abs(currentSlice(now) - slice) > 1) return false;
  const expected = Buffer.from(gatePassCode(secret, passId, slice));
  const given = Buffer.from(code);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
