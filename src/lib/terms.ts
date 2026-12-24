import { classLabel } from "@/lib/academics";
import { collegeDateISO } from "@/lib/utils";
import { academicStartYear } from "@/lib/utils/rollNumber";

// A school year runs April to March in two terms. Colleges don't use this file.
export type Term = 1 | 2;
export const SCHOOL_TERMS: Term[] = [1, 2];

/** "2026-27" for the year that starts in 2026. */
export const yearName = (start: number) => `${start}-${String((start + 1) % 100).padStart(2, "0")}`;

/** First day of the term, and the first day after it. Register dates are stored as UTC midnight. */
export function termDates(academicYear: number, term: Term): { from: Date; before: Date } {
  return term === 1
    ? { from: new Date(Date.UTC(academicYear, 3, 1)), before: new Date(Date.UTC(academicYear, 9, 1)) }
    : { from: new Date(Date.UTC(academicYear, 9, 1)), before: new Date(Date.UTC(academicYear + 1, 3, 1)) };
}

/** The term today falls in. */
export function currentTerm(today = new Date()): { academicYear: number; term: Term } {
  const academicYear = academicStartYear(today);
  return { academicYear, term: new Date(collegeDateISO(today)) < termDates(academicYear, 2).from ? 1 : 2 };
}

/** "Class 5, Section 1", with the stream added for Classes 11 and 12 ("Class 11 Science, Section 1"). */
export function fullClassName({ branch, year, section }: { branch: string; year: number; section: string }): string {
  const stream = year >= 14 ? ` ${branch.charAt(0)}${branch.slice(1).toLowerCase()}` : "";
  return `${classLabel(year)}${stream}, ${section}`;
}
