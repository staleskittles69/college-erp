import { ACADEMIC_YEAR_START_MONTH } from "../academics";
import { collegeDateISO } from "../utils";

// Academic roll number (Student.rollNo, what students log in with):
// {2-digit admission batch}{3-letter branch code}{5-digit sequence}
// e.g. "25CSE00001" — batch 2025, CSE, student #1 in that branch+year. The sequence counts across
// the whole branch+year. (User.rollNumber is different: the serial number within the section.)
export const BRANCH_CODES: Record<string, string> = {
  CSE: "CSE",
  ECE: "ECE",
  ME: "MEC",
  CE: "CIV",
  EEE: "EEE",
};

export function branchCode(branch: string): string {
  return BRANCH_CODES[branch] ?? branch.slice(0, 3).toUpperCase();
}

/**
 * The calendar year the current academic year started in, read in the college's time zone.
 * The academic year begins on the 1st of ACADEMIC_YEAR_START_MONTH: in October 2026 it is 2026,
 * in March 2027 it is still 2026.
 */
export function academicStartYear(today: Date = new Date()): number {
  const [year, month] = collegeDateISO(today).split("-").map(Number);
  return month >= ACADEMIC_YEAR_START_MONTH ? year : year - 1;
}

/**
 * Two-digit admission batch of a student currently in `year` (1-4) of study: first-years joined
 * this academic year, second-years the one before, and so on. Existing roll numbers are never
 * recomputed — this only decides the prefix for new ones.
 */
export function currentBatchYear(year: number, today: Date = new Date()): number {
  return (academicStartYear(today) - (year - 1)) % 100;
}

/** Everything before the 5-digit sequence, e.g. "25CSE". */
export function rollNoPrefix(branch: string, year: number, today: Date = new Date()): string {
  return `${String(currentBatchYear(year, today)).padStart(2, "0")}${branchCode(branch)}`;
}

export function formatRollNo(branch: string, year: number, sequence: number, today: Date = new Date()): string {
  return `${rollNoPrefix(branch, year, today)}${String(sequence).padStart(5, "0")}`;
}

export function rollNoToEmail(rollNo: string): string {
  return `${rollNo.toLowerCase()}@college.edu`;
}
