// The spreadsheets an admin can import, and how their headings are recognised. Used by the import
// page (to read a file) and the server (to check the rows). Safe for the browser.
import { IS_SCHOOL, TERMS } from "./institution";

export type ImportKind = "students" | "teachers";

export const IMPORT_FIELDS = ["name", "branch", "semester", "className", "stream", "section", "parentName", "parentEmail", "parentPhone", "email", "department"] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];

export interface ImportColumn {
  field: ImportField;
  heading: string;
  /** Other headings a school's own sheet might use, in lower case without spaces. */
  aliases: string[];
  required: boolean;
  help: string;
}

/** One line of the spreadsheet. `key` is made up once per line, so sending it twice can't add a person twice. */
export type ImportRow = { key: string; line: number } & Partial<Record<ImportField, string>>;

/** What the server says about a row before anything is saved. */
export interface CheckedRow {
  key: string;
  /** "Class 5, Section A" or "CSE semester 3, Section 1"; for a teacher, their department. */
  place: string;
  /** Any of these stops the row being imported. */
  problems: string[];
  notes: string[];
  /** Someone with this name is already in the class, or appears earlier in the file. */
  duplicate: boolean;
  /** The parent's email already belongs to this parent. `confirm`: the admin has to say it's the same person. */
  parentLink: { name: string; confirm: boolean } | null;
}

export interface ImportResult {
  key: string;
  ok: boolean;
  error?: string;
  login?: string;
  rollNo?: string;
  /** Missing when the person had already chosen their own password. */
  password?: string;
  parentLogin?: string;
  parentPassword?: string;
  note?: string;
}

export const MAX_IMPORT_ROWS = 2000;
/** Rows saved per request: hashing passwords is slow on purpose, so a bigger batch could time out. */
export const IMPORT_BATCH = 5;

const NAME: ImportColumn = { field: "name", heading: "Name", aliases: ["studentname", "teachername", "fullname", "student", "teacher"], required: true, help: "Full name" };
const SECTION: ImportColumn = { field: "section", heading: "Section", aliases: ["sec"], required: true, help: "For example A or 1" };

const CLASS_COLUMNS: ImportColumn[] = IS_SCHOOL
  ? [
      { field: "className", heading: "Class", aliases: ["grade", "std", "standard"], required: true, help: "Nursery, LKG, UKG or 1 to 12" },
      SECTION,
      { field: "stream", heading: "Stream", aliases: ["group"], required: false, help: "Classes 11 and 12 only: Science, Commerce or Humanities" },
    ]
  : [
      { field: "branch", heading: "Branch", aliases: ["department", "dept"], required: true, help: "For example CSE" },
      { field: "semester", heading: "Semester", aliases: ["sem"], required: true, help: "1 to 8" },
      SECTION,
    ];

const PARENT_COLUMNS: ImportColumn[] = [
  { field: "parentName", heading: "Parent name", aliases: ["guardianname"], required: false, help: "Optional" },
  { field: "parentEmail", heading: "Parent email", aliases: ["guardianemail", "parentemailid"], required: false, help: "Optional. Gives the parent their own login" },
  { field: "parentPhone", heading: "Parent phone", aliases: ["guardianphone", "parentmobile", "parentphoneno", "parentmobileno"], required: false, help: "Optional" },
];

const TEACHER_COLUMNS: ImportColumn[] = [
  NAME,
  { field: "email", heading: "Email", aliases: ["emailid", "emailaddress", "mail"], required: true, help: "What the teacher logs in with" },
  {
    field: "department",
    heading: IS_SCHOOL ? TERMS.branch : "Department",
    aliases: ["department", "dept", "branch", "stage"],
    required: true,
    help: IS_SCHOOL ? "For example Primary or Middle" : "For example CSE",
  },
];

export function importColumns(kind: ImportKind, withParents: boolean): ImportColumn[] {
  if (kind === "teachers") return TEACHER_COLUMNS;
  return [NAME, ...CLASS_COLUMNS, ...(withParents ? PARENT_COLUMNS : [])];
}

const plain = (value: unknown) => String(value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const textOf = (value: unknown) => String(value ?? "").trim().replace(/\s+/g, " ").slice(0, 200);

/**
 * Turns a sheet into rows. The headings can be in any order, and can sit a few lines down under a
 * title. `error` is a message for the admin when the sheet can't be used at all.
 */
export function readRows(sheet: unknown[][], columns: ImportColumn[], newKey: () => string): { rows: ImportRow[]; error?: string } {
  const matches = (column: ImportColumn, heading: unknown) => [plain(column.heading), ...column.aliases].includes(plain(heading));
  const scores = sheet.slice(0, 10).map((line) => columns.filter((column) => line.some((heading) => matches(column, heading))).length);
  const headingLine = scores.indexOf(Math.max(...scores, 1));
  if (headingLine < 0) return { rows: [], error: `No headings found. The sheet needs these: ${columns.filter((column) => column.required).map((column) => column.heading).join(", ")}.` };

  const places = columns.map((column) => ({ column, index: sheet[headingLine].findIndex((heading) => matches(column, heading)) }));
  const missing = places.filter(({ column, index }) => column.required && index < 0).map(({ column }) => column.heading);
  if (missing.length > 0) return { rows: [], error: `The sheet is missing ${missing.length === 1 ? "this heading" : "these headings"}: ${missing.join(", ")}.` };

  const rows: ImportRow[] = [];
  sheet.slice(headingLine + 1).forEach((line, offset) => {
    const row: ImportRow = { key: "", line: headingLine + offset + 2 };
    for (const { column, index } of places) {
      const value = index < 0 ? "" : textOf(line[index]);
      if (value) row[column.field] = value;
    }
    if (columns.some((column) => row[column.field])) rows.push({ ...row, key: newKey() });
  });
  if (rows.length === 0) return { rows, error: "There is nobody listed under the headings." };
  if (rows.length > MAX_IMPORT_ROWS) return { rows: [], error: `That's ${rows.length} people. Import at most ${MAX_IMPORT_ROWS} at a time.` };
  return { rows };
}

const ROMAN = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii"];

/** "LKG", "5", "Class 5" and "V" as the class numbers the ERP stores (Nursery = 1, Class 1 = 4). */
export function parseClassName(value: string): number | null {
  const text = plain(value).replace(/^(class|grade|std|standard)/, "");
  const prePrimary = ["nursery", "lkg", "ukg"].indexOf(text);
  if (prePrimary >= 0) return prePrimary + 1;
  const number = ROMAN.includes(text) ? ROMAN.indexOf(text) + 1 : /^\d{1,2}(st|nd|rd|th)?$/.test(text) ? parseInt(text, 10) : 0;
  return number >= 1 && number <= 12 ? number + 3 : null;
}

/** So "a" and "A", or "section 1" and "1", don't become two different sections. */
export function tidySection(value: string): string {
  const text = value.trim().replace(/^(section|sec)\.?\s+/i, "");
  if (/^\d+$/.test(text)) return `Section ${Number(text)}`;
  return /^[a-z]$/.test(text) ? text.toUpperCase() : text;
}
