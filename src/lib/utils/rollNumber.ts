import { ACADEMIC_YEAR_START_MONTH } from "../academics";
import { collegeDateISO } from "../utils";
import { DEFAULT_DEPARTMENTS } from "../../shared/departments";
import { IS_SCHOOL, LOGIN_EMAIL_DOMAIN } from "../../shared/institution";

// Academic roll number (Student.rollNo, what students log in with):
// {2-digit admission batch}{3-letter branch code}{5-digit sequence}
// e.g. "25CSE00001" — batch 2025, CSE, student #1 in that branch+year. The sequence counts across
// the whole branch+year. (User.rollNumber is different: the serial number within the section.)
const DEFAULT_ROLL_CODES: Record<string, string> = Object.fromEntries(
  DEFAULT_DEPARTMENTS.map((department) => [department.name, department.rollCode])
);

/** The branch's roll-number code: the department's own rollCode, else the default, else its first 3 letters. */
export function branchCode(branch: string, rollCode?: string | null): string {
  return rollCode || DEFAULT_ROLL_CODES[branch] || branch.slice(0, 3).toUpperCase();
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
 * recomputed — this only decides the prefix for new ones. Schools admit into any class, so there
 * the batch is simply the year the student joined.
 */
export function currentBatchYear(year: number, today: Date = new Date()): number {
  return (academicStartYear(today) - (IS_SCHOOL ? 0 : year - 1)) % 100;
}

/** Everything before the 5-digit sequence, e.g. "25CSE". */
export function rollNoPrefix(branch: string, year: number, today: Date = new Date(), rollCode?: string | null): string {
  return `${String(currentBatchYear(year, today)).padStart(2, "0")}${branchCode(branch, rollCode)}`;
}

export function formatRollNo(
  branch: string,
  year: number,
  sequence: number,
  today: Date = new Date(),
  rollCode?: string | null
): string {
  return `${rollNoPrefix(branch, year, today, rollCode)}${String(sequence).padStart(5, "0")}`;
}

export function rollNoToEmail(rollNo: string): string {
  return `${rollNo.toLowerCase()}@${LOGIN_EMAIL_DOMAIN}`;
}
