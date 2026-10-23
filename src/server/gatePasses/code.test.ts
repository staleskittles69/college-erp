import { describe, expect, it } from "vitest";
import { currentSlice, gatePassQrText, newGatePassSecret, parseGatePassQrText, sliceEndsAt, verifyGatePassCode } from "./code";

const PASS_ID = "64b000000000000000000001";

describe("gate pass QR codes", () => {
  it("round-trips through the QR text and verifies in the current slice", () => {
    const secret = newGatePassSecret();
    const now = new Date("2026-10-23T09:00:10Z");
    const slice = currentSlice(now);
    const parsed = parseGatePassQrText(gatePassQrText(secret, PASS_ID, slice))!;
    expect(parsed).toMatchObject({ passId: PASS_ID, slice });
    expect(verifyGatePassCode(secret, parsed.passId, parsed.slice, parsed.code, now)).toBe(true);
  });

  it("accepts one slice either side, but not an older screenshot", () => {
    const secret = newGatePassSecret();
    const now = new Date("2026-10-23T09:00:10Z");
    const slice = currentSlice(now);
    const code = (s: number) => parseGatePassQrText(gatePassQrText(secret, PASS_ID, s))!.code;
    expect(verifyGatePassCode(secret, PASS_ID, slice - 1, code(slice - 1), now)).toBe(true);
    expect(verifyGatePassCode(secret, PASS_ID, slice - 2, code(slice - 2), now)).toBe(false);
  });

  it("rejects a code made with another secret, or for another pass", () => {
    const now = new Date();
    const slice = currentSlice(now);
    const forged = parseGatePassQrText(gatePassQrText(newGatePassSecret(), PASS_ID, slice))!.code;
    expect(verifyGatePassCode(newGatePassSecret(), PASS_ID, slice, forged, now)).toBe(false);
    const secret = newGatePassSecret();
    const other = parseGatePassQrText(gatePassQrText(secret, "64b000000000000000000002", slice))!.code;
    expect(verifyGatePassCode(secret, PASS_ID, slice, other, now)).toBe(false);
  });

  it("ignores text that isn't one of our codes", () => {
    expect(parseGatePassQrText("hello")).toBeNull();
    expect(parseGatePassQrText(`GP1.not-an-id.1.abcdefghijklmnop`)).toBeNull();
  });

  it("knows when the current QR expires", () => {
    const now = new Date("2026-10-23T09:00:10Z");
    expect(sliceEndsAt(currentSlice(now)).getTime()).toBeGreaterThan(now.getTime());
  });
});
