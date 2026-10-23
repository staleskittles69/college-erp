import { describe, it, expect } from "vitest";
import {
  addDays,
  collegeTime,
  displayStatus,
  formatLeaveTime,
  nextStatus,
  passState,
  passWindow,
  validateRequestInput,
} from "./gatePass";
import {
  currentSlice,
  gatePassCode,
  gatePassQrText,
  parseGatePassQrText,
  sliceEndsAt,
  verifyGatePassCode,
} from "@/server/gatePasses/code";

// 10:00 AM on 18 Oct 2026 in India.
const NOW = new Date("2026-10-18T10:00:00+05:30");
const REASON = "Doctor's appointment";

describe("validateRequestInput", () => {
  it("accepts a later time today and any time up to a week ahead", () => {
    expect(validateRequestInput({ date: "2026-10-18", leaveTime: "14:30", reason: REASON }, NOW)).toBeNull();
    expect(validateRequestInput({ date: "2026-10-25", leaveTime: "09:00", reason: REASON }, NOW)).toBeNull();
  });

  it("rejects past days, past times today and dates more than 7 days ahead", () => {
    expect(validateRequestInput({ date: "2026-10-17", leaveTime: "14:30", reason: REASON }, NOW)).toMatch(/passed/);
    expect(validateRequestInput({ date: "2026-10-18", leaveTime: "09:59", reason: REASON }, NOW)).toMatch(/passed/);
    expect(validateRequestInput({ date: "2026-10-26", leaveTime: "09:00", reason: REASON }, NOW)).toMatch(/7 days/);
  });

  it("rejects malformed dates and times", () => {
    expect(validateRequestInput({ date: "2026-02-30", leaveTime: "14:30", reason: REASON }, NOW)).toMatch(/date/);
    expect(validateRequestInput({ date: "2026-10-18", leaveTime: "2:30 PM", reason: REASON }, NOW)).toMatch(/time/);
    expect(validateRequestInput({ date: "2026-10-18", leaveTime: "24:00", reason: REASON }, NOW)).toMatch(/time/);
  });

  it("needs a real reason of sensible length", () => {
    expect(validateRequestInput({ date: "2026-10-18", leaveTime: "14:30", reason: "   hi  " }, NOW)).toMatch(/reason/);
    expect(validateRequestInput({ date: "2026-10-18", leaveTime: "14:30", reason: "x".repeat(301) }, NOW)).toMatch(/300/);
    expect(validateRequestInput({ date: "2026-10-18", leaveTime: "14:30", reason: undefined }, NOW)).toMatch(/reason/);
  });

  it("uses the India date, not UTC, just after midnight", () => {
    // 00:30 on 19 Oct in India is still 18 Oct in UTC.
    const justAfterMidnight = new Date("2026-10-19T00:30:00+05:30");
    expect(validateRequestInput({ date: "2026-10-19", leaveTime: "09:00", reason: REASON }, justAfterMidnight)).toBeNull();
    expect(validateRequestInput({ date: "2026-10-18", leaveTime: "23:00", reason: REASON }, justAfterMidnight)).toMatch(/passed/);
  });
});

describe("passWindow / passState", () => {
  it("opens 30 minutes before the leave time and closes at midnight India time", () => {
    const { opensAt, closesAt } = passWindow("2026-10-18", "14:30");
    expect(opensAt.toISOString()).toBe(new Date("2026-10-18T14:00:00+05:30").toISOString());
    expect(closesAt.toISOString()).toBe(new Date("2026-10-19T00:00:00+05:30").toISOString());
  });

  it("is not_yet, then active, then expired", () => {
    const pass = { date: "2026-10-18", leaveTime: "14:30" };
    expect(passState(pass, new Date("2026-10-18T13:59:59+05:30"))).toBe("not_yet");
    expect(passState(pass, new Date("2026-10-18T14:00:00+05:30"))).toBe("active");
    expect(passState(pass, new Date("2026-10-18T23:59:59+05:30"))).toBe("active");
    expect(passState(pass, new Date("2026-10-19T00:00:00+05:30"))).toBe("expired");
  });
});

describe("displayStatus", () => {
  const nextDay = new Date("2026-10-19T08:00:00+05:30");

  it("shows pending and approved passes from a past day as expired", () => {
    for (const status of ["pending_mentor", "pending_admin", "approved"] as const) {
      expect(displayStatus({ status, date: "2026-10-18", leaveTime: "14:30" }, nextDay)).toBe("expired");
    }
  });

  it("leaves finished decisions alone", () => {
    expect(displayStatus({ status: "rejected", date: "2026-10-18", leaveTime: "14:30" }, nextDay)).toBe("rejected");
    expect(displayStatus({ status: "cancelled", date: "2026-10-18", leaveTime: "14:30" }, nextDay)).toBe("cancelled");
    expect(displayStatus({ status: "pending_mentor", date: "2026-10-18", leaveTime: "14:30" }, NOW)).toBe("pending_mentor");
  });
});

describe("nextStatus", () => {
  it("mentor decides only while it's waiting for them", () => {
    expect(nextStatus("mentor", "approve", "pending_mentor")).toBe("pending_admin");
    expect(nextStatus("mentor", "reject", "pending_mentor")).toBe("rejected");
    expect(nextStatus("mentor", "approve", "pending_admin")).toBeNull();
    expect(nextStatus("mentor", "cancel", "pending_mentor")).toBeNull();
  });

  it("admin can decide at either pending stage", () => {
    expect(nextStatus("admin", "approve", "pending_admin")).toBe("approved");
    expect(nextStatus("admin", "approve", "pending_mentor")).toBe("approved");
    expect(nextStatus("admin", "reject", "pending_admin")).toBe("rejected");
    expect(nextStatus("admin", "approve", "approved")).toBeNull();
    expect(nextStatus("admin", "approve", "rejected")).toBeNull();
  });

  it("student can cancel anything still open, and nothing else", () => {
    expect(nextStatus("student", "cancel", "pending_mentor")).toBe("cancelled");
    expect(nextStatus("student", "cancel", "approved")).toBe("cancelled");
    expect(nextStatus("student", "cancel", "rejected")).toBeNull();
    expect(nextStatus("student", "approve", "pending_mentor")).toBeNull();
  });
});

describe("time helpers", () => {
  it("formats and converts college times", () => {
    expect(formatLeaveTime("14:30")).toBe("2:30 PM");
    expect(formatLeaveTime("00:05")).toBe("12:05 AM");
    expect(formatLeaveTime("12:00")).toBe("12:00 PM");
    expect(collegeTime(new Date("2026-10-18T08:45:00Z"))).toBe("14:15");
    expect(addDays("2026-10-31", 1)).toBe("2026-11-01");
  });
});

describe("rotating QR code", () => {
  const secret = "test-secret";
  const passId = "6710a1b2c3d4e5f6a7b8c9d0";
  const slice = currentSlice(NOW);

  it("changes every 30 seconds", () => {
    expect(sliceEndsAt(slice).getTime() - NOW.getTime()).toBeLessThanOrEqual(30_000);
    expect(gatePassCode(secret, passId, slice)).not.toBe(gatePassCode(secret, passId, slice + 1));
    expect(gatePassCode(secret, passId, slice)).toHaveLength(16);
  });

  it("verifies the current and neighbouring slices but not older ones", () => {
    const code = gatePassCode(secret, passId, slice);
    expect(verifyGatePassCode(secret, passId, slice, code, NOW)).toBe(true);
    expect(verifyGatePassCode(secret, passId, slice, code, new Date(NOW.getTime() + 30_000))).toBe(true);
    expect(verifyGatePassCode(secret, passId, slice, code, new Date(NOW.getTime() + 90_000))).toBe(false);
  });

  it("rejects codes made with another secret or for another pass", () => {
    expect(verifyGatePassCode(secret, passId, slice, gatePassCode("other-secret", passId, slice), NOW)).toBe(false);
    const otherPass = "6710a1b2c3d4e5f6a7b8c9d1";
    expect(verifyGatePassCode(secret, passId, slice, gatePassCode(secret, otherPass, slice), NOW)).toBe(false);
    expect(verifyGatePassCode(secret, passId, slice, "short", NOW)).toBe(false);
  });

  it("round-trips through the QR text", () => {
    const parsed = parseGatePassQrText(gatePassQrText(secret, passId, slice));
    expect(parsed).toEqual({ passId, slice, code: gatePassCode(secret, passId, slice) });
    expect(parseGatePassQrText("GP1.not-an-id.1.abc")).toBeNull();
    expect(parseGatePassQrText("APPROVED")).toBeNull();
  });
});
