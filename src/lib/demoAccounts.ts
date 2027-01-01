import { IS_SCHOOL, LOGIN_EMAIL_DOMAIN } from "../shared/institution";

// Only the public demo sites set this. Without it a copy has no demo buttons, and no account is
// treated as a demo one, so a real school's logins can always be changed.
export const IS_DEMO = process.env.NEXT_PUBLIC_DEMO === "1";

// The one-click demo logins shown on the login page. Every visitor shares them, so the server
// refuses anything that would break them for the next visitor (password changes, deletes,
// signing out other devices).
const COLLEGE_LOGINS = [
  { label: "Admin", email: "admin@college.edu", password: "admin123" },
  { label: "Teacher", email: "drrameshiyer.cse@college.edu", password: "asdfghjkl4" },
  { label: "Student", email: "25CSE00001", password: "student123" },
];

// Created by scripts/seed-school.ts.
const SCHOOL_LOGINS = [
  { label: "Admin", email: "admin@school.edu", password: "admin123" },
  { label: "Teacher", email: "meera.nair@school.edu", password: "teacher123" },
  { label: "Student", email: "26PRI00001", password: "student123" },
  { label: "Parent", email: "leela.menon@school.edu", password: "parent123" },
];

export const DEMO_LOGINS = !IS_DEMO ? [] : IS_SCHOOL ? SCHOOL_LOGINS : COLLEGE_LOGINS;

// Same rule as loginEmail() in server/auth/service.ts: a bare roll number is stored as <roll>@<login domain>.
const storedEmail = (login: string) => {
  const normalized = login.trim().toLowerCase();
  return normalized.includes("@") ? normalized : `${normalized}@${LOGIN_EMAIL_DOMAIN}`;
};

const DEMO_EMAILS = new Set(DEMO_LOGINS.map((login) => storedEmail(login.email)));

export const DEMO_ACCOUNT_LOCKED = "Demo accounts can't be changed, so the demo keeps working for everyone.";

export function isDemoAccount(email: string | null | undefined): boolean {
  return !!email && DEMO_EMAILS.has(storedEmail(email));
}
