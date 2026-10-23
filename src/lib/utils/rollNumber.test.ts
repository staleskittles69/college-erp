import { describe, expect, it } from "vitest";
import { academicStartYear, currentBatchYear, formatRollNo, rollNoPrefix } from "./rollNumber";

// Noon UTC keeps these dates on the same calendar day in India.
const on = (iso: string) => new Date(`${iso}T06:30:00Z`);

describe("academicStartYear", () => {
  it("rolls over on 1 July (college time zone)", () => {
    expect(academicStartYear(on("2026-06-30"))).toBe(2025);
    expect(academicStartYear(on("2026-07-01"))).toBe(2026);
    expect(academicStartYear(on("2027-03-15"))).toBe(2026);
  });

  it("uses India's date, not UTC's", () => {
    // 30 June 20:00 UTC is already 1 July 01:30 in India.
    expect(academicStartYear(new Date("2026-06-30T20:00:00Z"))).toBe(2026);
  });
});

describe("currentBatchYear", () => {
  it("counts back one batch per year of study", () => {
    const today = on("2026-10-23");
    expect([1, 2, 3, 4].map((year) => currentBatchYear(year, today))).toEqual([26, 25, 24, 23]);
  });

  it("keeps the old prefixes until the rollover", () => {
    expect(currentBatchYear(1, on("2026-06-30"))).toBe(25);
  });

  it("wraps at the century and pads to two digits", () => {
    expect(currentBatchYear(1, on("2100-08-01"))).toBe(0);
    expect(rollNoPrefix("CSE", 1, on("2100-08-01"))).toBe("00CSE");
    expect(rollNoPrefix("CSE", 2, on("2100-08-01"))).toBe("99CSE");
  });
});

describe("formatRollNo", () => {
  it("builds batch + branch code + 5-digit sequence", () => {
    expect(formatRollNo("ME", 1, 42, on("2026-10-23"))).toBe("26MEC00042");
  });
});

describe("branchCode", () => {
  it("prefers the department's own code, then the default, then the first three letters", async () => {
    const { branchCode } = await import("./rollNumber");
    expect(branchCode("ME", "MXX")).toBe("MXX");
    expect(branchCode("ME")).toBe("MEC");
    expect(branchCode("AIDS")).toBe("AID");
  });
});
