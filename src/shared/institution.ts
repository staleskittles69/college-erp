// What kind of institution this copy of the ERP is for. Set per deployment with
// NEXT_PUBLIC_INSTITUTION_TYPE ("college" or "school"); leaving it out means college.
// Safe for the browser and the Edge middleware: no database or Node-only imports.

export type InstitutionType = "college" | "school";

export function parseInstitutionType(value: string | undefined): InstitutionType {
  const type = value?.trim() || "college";
  if (type !== "college" && type !== "school") {
    throw new Error(`NEXT_PUBLIC_INSTITUTION_TYPE must be "college" or "school", not "${type}"`);
  }
  return type;
}

// Next only fills in NEXT_PUBLIC_ values in browser code when the full name is written out like this.
export const INSTITUTION_TYPE = parseInstitutionType(process.env.NEXT_PUBLIC_INSTITUTION_TYPE);
export const IS_SCHOOL = INSTITUTION_TYPE === "school";

/** The words screens use for each kind of institution. Database fields keep the college names. */
const WORDS = {
  college: {
    institution: "college",
    branch: "Branch",
    branches: "Branches",
    year: "Year",
    years: "years",
    mentor: "Mentor",
    emailDomain: "college.edu",
  },
  school: {
    institution: "school",
    branch: "Stage",
    branches: "Stages",
    year: "Class",
    years: "classes",
    mentor: "Class teacher",
    emailDomain: "school.edu",
  },
} as const;

export const TERMS = WORDS[INSTITUTION_TYPE];

/** Login emails made from a roll number end in this. */
export const LOGIN_EMAIL_DOMAIN = TERMS.emailDomain;

const SCHOOL_WORDS: Record<string, string> = {
  college: "school",
  branch: "stage",
  branches: "stages",
  year: "class",
  years: "classes",
  mentor: "class teacher",
  mentors: "class teachers",
  semester: "year",
  semesters: "years",
};

/** Turns a sentence written for a college into the school version. College copies get it back unchanged. */
export function say(text: string): string {
  if (!IS_SCHOOL) return text;
  return text.replace(/\b(college|branch(?:es)?|years?|mentors?|semesters?)\b/gi, (word) => {
    const swapped = SCHOOL_WORDS[word.toLowerCase()];
    return word[0] === word[0].toUpperCase() ? swapped[0].toUpperCase() + swapped.slice(1) : swapped;
  });
}
