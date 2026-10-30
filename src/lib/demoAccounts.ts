// The one-click demo logins shown on the login page. Every visitor shares them, so the server
// refuses anything that would break them for the next visitor (password changes, deletes,
// signing out other devices).
export const DEMO_LOGINS = [
  { label: "Admin", email: "admin@college.edu", password: "admin123" },
  { label: "Teacher", email: "drrameshiyer.cse@college.edu", password: "asdfghjkl4" },
  { label: "Student", email: "25CSE00001", password: "student123" },
];

// Same rule as loginEmail() in server/auth/service.ts: a bare roll number is stored as <roll>@college.edu.
const storedEmail = (login: string) => {
  const normalized = login.trim().toLowerCase();
  return normalized.includes("@") ? normalized : `${normalized}@college.edu`;
};

const DEMO_EMAILS = new Set(DEMO_LOGINS.map((login) => storedEmail(login.email)));

export const DEMO_ACCOUNT_LOCKED = "Demo accounts can't be changed, so the demo keeps working for everyone.";

export function isDemoAccount(email: string | null | undefined): boolean {
  return !!email && DEMO_EMAILS.has(storedEmail(email));
}
