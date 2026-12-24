import { DEFAULT_DEPARTMENTS, SCHOOL_STAGES } from "../shared/departments";
import { IS_SCHOOL } from "../shared/institution";

// Default branch codes, for seed scripts and as a fallback before departments are seeded.
// The portal reads the real list from the Department collection (useDepartments / server/departments).
export const BRANCHES = DEFAULT_DEPARTMENTS.map((department) => department.name);
// Years of study in a college. In a school these are the classes, Nursery (1) to Class 12 (15).
export const YEARS = Array.from({ length: IS_SCHOOL ? 15 : 4 }, (_, index) => index + 1);
export const BACKLOG_FAIL_THRESHOLD_PCT = IS_SCHOOL ? 33 : 40;
export const LOW_ATTENDANCE_THRESHOLD_PCT = 75;
export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const PERIODS = IS_SCHOOL ? [1, 2, 3, 4, 5, 6, 7, 8] : [1, 2, 3, 4, 5, 6];
// Month (1-12) the academic year starts in. New first-years admitted from this month on get the new batch prefix.
export const ACADEMIC_YEAR_START_MONTH = IS_SCHOOL ? 4 : 7;
export const TEST_TYPES = IS_SCHOOL
  ? ["Unit Test", "Half Yearly", "Annual Exam", "Quiz", "Assignment Test"]
  : ["Unit Test", "Mid Term", "Semester", "Quiz", "Assignment Test"];

// Schools take one register a day. It is stored as period 1 under this subject.
export const DAILY_ATTENDANCE = { subject: "Daily attendance", period: 1 };

const SCHOOL_PERIOD_TIMES: Record<number, string> = {
  1: "8:00 AM – 8:40 AM",
  2: "8:40 AM – 9:20 AM",
  3: "9:20 AM – 10:00 AM",
  4: "10:00 AM – 10:40 AM",
  5: "11:00 AM – 11:40 AM",
  6: "11:40 AM – 12:20 PM",
  7: "12:20 PM – 1:00 PM",
  8: "1:00 PM – 1:40 PM",
};

const COLLEGE_PERIOD_TIMES: Record<number, string> = {
  1: "9:00 AM – 9:50 AM",
  2: "9:50 AM – 10:40 AM",
  3: "10:55 AM – 11:45 AM",
  4: "11:45 AM – 12:35 PM",
  5: "1:20 PM – 2:10 PM",
  6: "2:10 PM – 3:00 PM",
};

export const PERIOD_TIMES = IS_SCHOOL ? SCHOOL_PERIOD_TIMES : COLLEGE_PERIOD_TIMES;

/** How long after a period starts the teacher's "Take attendance" button stays available. */
export const ATTENDANCE_WINDOW_MINUTES = 10;

const TIME_RANGE = /^\s*(\d{1,2}):(\d{2})\s*(AM|PM)?\s*[–-]\s*(\d{1,2}):(\d{2})\s*(AM|PM)?\s*$/i;

// One clock reading -> minutes since midnight. With an explicit AM/PM it's read literally.
// Without one (timetable rows saved before AM/PM was added, e.g. "1:20 – 2:10") it assumes a
// school day: 8–12 is morning/noon, 1–7 is afternoon.
function toMinutes(hour: number, minute: number, meridiem?: string): number | null {
  if (minute > 59) return null;
  if (meridiem) {
    if (hour < 1 || hour > 12) return null;
    return ((hour % 12) + (meridiem.toUpperCase() === "PM" ? 12 : 0)) * 60 + minute;
  }
  if (hour > 23) return null;
  return (hour < 8 ? hour + 12 : hour) * 60 + minute;
}

/** Parses "9:00 AM – 9:50 AM" (or the older "9:00 – 9:50") into minutes since midnight; null if unreadable. */
export function parsePeriodTime(time: string): { start: number; end: number } | null {
  const match = TIME_RANGE.exec(time);
  if (!match) return null;
  const start = toMinutes(Number(match[1]), Number(match[2]), match[3]);
  const end = toMinutes(Number(match[4]), Number(match[5]), match[6]);
  return start === null || end === null ? null : { start, end };
}

function formatMinutes(totalMinutes: number): string {
  const hour24 = Math.floor(totalMinutes / 60);
  const minute = String(totalMinutes % 60).padStart(2, "0");
  return `${hour24 % 12 || 12}:${minute} ${hour24 >= 12 ? "PM" : "AM"}`;
}

/** Adds AM/PM to older saved times; already-labelled times come back the same. Unreadable text is returned as-is. */
export function formatPeriodTime(time: string): string {
  const range = parsePeriodTime(time);
  return range ? `${formatMinutes(range.start)} – ${formatMinutes(range.end)}` : time;
}

/** True during the first ATTENDANCE_WINDOW_MINUTES of a period: open at the start time, closed exactly 10 minutes later. */
export function isAttendanceWindowOpen(time: string, now: Date): boolean {
  const range = parsePeriodTime(time);
  if (!range) return false;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  return nowMinutes >= range.start && nowMinutes < range.start + ATTENDANCE_WINDOW_MINUTES;
}

const PRE_PRIMARY_CLASSES: Record<number, string> = { 1: "Nursery", 2: "LKG", 3: "UKG" };
const YEAR_SUFFIXES: Record<number, string> = { 1: "1st", 2: "2nd", 3: "3rd", 4: "4th" };

export function yearLabel(year: number | string): string {
  const numericYear = Number(year);
  if (IS_SCHOOL) return PRE_PRIMARY_CLASSES[numericYear] ?? `Class ${numericYear - 3}`;
  return `${YEAR_SUFFIXES[numericYear] ?? `${numericYear}th`} Year`;
}

/** "Year 2" in a college, "Class 5" in a school. */
export function classLabel(year: number | string): string {
  return IS_SCHOOL ? yearLabel(year) : `Year ${year}`;
}

export function isAssignmentType(testType?: string | null): boolean {
  return !!testType && testType.toLowerCase().includes("assignment");
}

/** 1 → "1st-year" (or "class-5" in a school), as used in page addresses. */
export function yearSlug(year: number): string {
  return yearLabel(YEARS.includes(year) ? year : 1).toLowerCase().replace(/\s+/g, "-");
}

/** "1st-year" → 1; undefined for anything else. */
export function yearFromSlug(slug: string): number | undefined {
  return YEARS.find((year) => yearSlug(year) === slug);
}

/** The years a branch has: all of them in a college, only the stage's own classes in a school. */
export function yearsOf(branch: string): number[] {
  if (!IS_SCHOOL) return YEARS;
  return SCHOOL_STAGES.find((stage) => stage.name === branch)?.years ?? [];
}

/** False for a pair that can't exist, like Class 11 in the Primary stage. */
export function isClassInBranch(branch: string, year: number): boolean {
  return yearsOf(branch).includes(year);
}

const YEAR_SUBTITLES: Record<number, string> = {
  1: "Foundation courses — Semester 1 & 2",
  2: "Core subjects — Semester 3 & 4",
  3: "Specialisation begins — Semester 5 & 6",
  4: "Final year & project — Semester 7 & 8",
};

/** The year (or class) cards shown inside one branch (or stage). */
export function yearCards(branch: string) {
  return yearsOf(branch).map((year) => ({
    year,
    label: yearLabel(year),
    slug: yearSlug(year),
    subtitle: IS_SCHOOL ? "Sections and students" : YEAR_SUBTITLES[year],
  }));
}

/** "Section 1" → "section-1" (the URL form used by the student-list pages). */
export function sectionSlug(section: string): string {
  return section.toLowerCase().replace(/\s+/g, "-");
}

export function studentDetailUrl(student: { _id: string; branch: string; year: number; section: string }): string {
  const branch = student.branch.toLowerCase();
  return `/admin/${branch}/${yearSlug(student.year)}/${sectionSlug(student.section)}/${student._id}`;
}

/** Link to the teacher Attendance page with this class and period already selected. */
export function teacherAttendanceUrl(cls: { branch: string; year: number; section: string; subject: string; period: number }): string {
  const params = new URLSearchParams({
    branch: cls.branch,
    year: String(cls.year),
    section: cls.section,
    subject: cls.subject,
    period: String(cls.period),
  });
  return `/teachers/attendance?${params.toString()}`;
}
