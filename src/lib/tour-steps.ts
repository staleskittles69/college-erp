// Content for the walkthrough (see components/ui/ProductTour.tsx): the first-login tour of the menu and
// top bar lives here; the per-page tours live in lib/tour-pages/. All the wording is in these files —
// edit or delete entries freely; steps whose target isn't on the page are skipped automatically, so
// nothing breaks if a menu item or page element is renamed or removed.

import { BRAND } from "@/shared/branding";
import { IS_SCHOOL, say } from "@/shared/institution";
import { ACCOUNTANT_PAGES } from "./tour-pages/accountant";
import { PARENT_PAGES } from "./tour-pages/parent";
import { STUDENT_PAGES } from "./tour-pages/student";
import { TEACHER_PAGES } from "./tour-pages/teacher";
import { ADMIN_PAGES } from "./tour-pages/admin";

export type TourRole = "admin" | "teacher" | "student" | "parent" | "accountant";

export interface TourStep {
  /** CSS selector of the thing to highlight. Leave out for a centered popup with no highlight. */
  element?: string;
  title: string;
  description: string;
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
  /** Only shows up sometimes (e.g. a warning, or a button that needs data) — don't wait for it to appear. */
  optional?: boolean;
}

/** Walkthrough of one page's contents. Shown the first time someone opens the page, and by the ? button. */
export interface PageTour {
  /** Route, with [brackets] for the changing parts, e.g. "/admin/[branch]/[year]". */
  path: string;
  /** Opening popup (no highlight) that says what the page is for. */
  intro: TourStep;
  steps: TourStep[];
}

export interface TourPlan {
  /** The dashboard: the first-login tour runs here, and its ? button replays the whole tour. */
  home: string;
  welcome: TourStep;
  sidebar: TourStep[];
  navbar: TourStep[];
  pages: PageTour[];
}

/** The mobile-only step that points at the ☰ button (the sidebar is a slide-out drawer there). */
export const MOBILE_MENU_STEP: TourStep = {
  element: '[aria-label="Open menu"]',
  title: "Your menu",
  description: "Tap here to open the menu. Let's look inside.",
  side: "bottom",
  align: "start",
};

const navLink = (href: string) => `aside a[href="${href}"]`;

const BELL_STEP: TourStep = {
  element: 'button[aria-label="Notifications"]',
  title: "Notifications",
  description: "New replies, messages and forum mentions show up here, so you don't miss anything.",
  side: "bottom",
  align: "end",
};

const LOGOUT_STEP: TourStep = {
  element: 'button[aria-label="Logout"]',
  title: "Logout",
  description: "Click here when you're done. Always log out on a shared computer.",
  side: "bottom",
  align: "end",
};

const HELP_STEP: TourStep = {
  element: 'button[aria-label="Take a tour"]',
  title: "Need help on a page?",
  description: "Click this ? button on any page to have everything on it explained. On the Dashboard it replays this whole tour.",
  side: "bottom",
  align: "end",
};

const REPLAY_HINT = "Each page also explains itself the first time you open it, and the ? button at the top explains whichever page you're on.";

const STUDENT_PLAN: TourPlan = {
  home: "/student",
  welcome: {
    title: `Welcome to ${BRAND.name}!`,
    description: `Here's a quick tour of your student portal. ${REPLAY_HINT}`,
  },
  sidebar: [
    { element: navLink("/student"), title: "Dashboard", description: "Your home page: today's classes, upcoming tests and deadlines, and the latest notices at a glance." },
    { element: navLink("/student/courses"), title: "Courses", description: "The courses you're enrolled in this semester." },
    { element: navLink("/student/assignments"), title: "Assignments", description: "Your scheduled tests and assessments, with dates so you can plan ahead." },
    { element: navLink("/student/attendance"), title: "Attendance", description: "Your attendance record and percentage for each subject." },
    { element: navLink("/student/grades"), title: "Grades", description: "Your subject-wise marks and performance." },
    { element: navLink("/student/report-cards"), title: "Report Cards", description: "Your report card for each term, ready to print." },
    { element: navLink("/student/diary"), title: "Diary", description: "Homework and notes from your teachers." },
    { element: navLink("/student/announcements"), title: "Announcements", description: "Notices and news from the college." },
    { element: navLink("/student/timetable"), title: "Timetable", description: "Your weekly class schedule." },
    { element: navLink("/student/queries"), title: "Queries", description: "Send a question to the admin office or a teacher, and track their reply here." },
    { element: navLink("/student/forums"), title: "Forums", description: "Chat with other students. Teachers may drop in to help." },
    { element: navLink("/student/resources"), title: "Resources", description: "Study materials and notes shared by your teachers." },
    { element: navLink("/student/profile"), title: "Profile", description: "Your personal, education and family details." },
    { element: navLink("/student/settings"), title: "Settings", description: "Change your password here." },
  ],
  navbar: [BELL_STEP, LOGOUT_STEP, HELP_STEP],
  pages: STUDENT_PAGES,
};

const TEACHER_PLAN: TourPlan = {
  home: "/teachers",
  welcome: {
    title: `Welcome to ${BRAND.name}!`,
    description: `Here's a quick tour of your teacher portal. ${REPLAY_HINT}`,
  },
  sidebar: [
    { element: navLink("/teachers"), title: "Dashboard", description: "Your home page: an overview and today's classes." },
    { element: navLink("/teachers/students"), title: "Students", description: "Pick a branch to browse students by year and section." },
    { element: navLink("/teachers/attendance"), title: "Attendance", description: "Mark attendance for the classes assigned to you." },
    { element: navLink("/teachers/marks"), title: "Marks", description: "Enter exam marks for the classes and subjects you teach." },
    { element: navLink("/teachers/report-cards"), title: "Report Cards", description: "Add remarks to the report cards of the class you look after." },
    { element: navLink("/teachers/diary"), title: "Diary", description: "Write homework and notes for your classes." },
    { element: navLink("/teachers/timetable"), title: "Timetable", description: "Your teaching schedule, as set up by the admin." },
    { element: navLink("/teachers/assignments"), title: "Assignments", description: "Create assignments for your classes and attach files." },
    { element: navLink("/teachers/notices"), title: "Notices", description: "College-wide notices, and where you can post one for your class." },
    { element: navLink("/teachers/queries"), title: "Queries", description: "Questions from students, plus your own queries to the admin. A reply is needed to close a query." },
    { element: navLink("/teachers/forums"), title: "Forums", description: "Join any student forum as a moderator." },
    { element: navLink("/teachers/messages"), title: "Messages", description: "Chat directly with the admin and other teachers, or in the All Staff group." },
    { element: navLink("/teachers/resources"), title: "Resources", description: "Upload notes and study materials for your students." },
    { element: navLink("/teachers/settings"), title: "Settings", description: "Change your password here." },
  ],
  navbar: [BELL_STEP, LOGOUT_STEP, HELP_STEP],
  pages: TEACHER_PAGES,
};

const ADMIN_PLAN: TourPlan = {
  home: "/admin",
  welcome: {
    title: "Welcome to the Admin Panel",
    description: `Here's a quick tour of what you can manage. ${REPLAY_HINT}`,
  },
  sidebar: [
    { element: navLink("/admin"), title: "Dashboard", description: "College-wide numbers at a glance, with a card for each branch." },
    { element: navLink("/admin/branches"), title: "Branches", description: "Add branches and drill down into years, sections and students." },
    { element: navLink("/admin/students"), title: "Students", description: "Browse, add and manage student records and their logins." },
    { element: navLink("/admin/admissions"), title: "Admissions", description: "Follow each family from first enquiry to admission." },
    { element: navLink("/admin/teachers"), title: "Teachers", description: "Manage teachers by department, and assign them classes and subjects." },
    { element: navLink("/admin/import"), title: "Import", description: "Add many students or teachers at once from an Excel file." },
    { element: navLink("/admin/tests"), title: "Schedule Tests", description: "Schedule tests and exams, including a run of consecutive exams like mid-terms." },
    { element: navLink("/admin/announcements"), title: "Announcements", description: "Post notices for students, teachers, or both." },
    { element: navLink("/admin/timetable"), title: "Timetable", description: "Set each class's weekly timetable." },
    { element: navLink("/admin/attendance"), title: "Attendance", description: "Pick a class, subject and date, then mark students present or absent." },
    { element: navLink("/admin/report-cards"), title: "Report Cards", description: "Check each class's report cards and publish them to families." },
    { element: navLink("/admin/queries"), title: "Queries", description: "Questions sent to you by students and teachers. Reply to close them." },
    { element: navLink("/admin/forums"), title: "Forums", description: "Keep an eye on the student forums." },
    { element: navLink("/admin/messages"), title: "Messages", description: "Chat directly with teachers, or in the All Staff group." },
    { element: navLink("/admin/audit-logs"), title: "Audit Logs", description: "A record of who changed what in the system." },
    { element: navLink("/admin/settings"), title: "Settings", description: "Manage your admin account and change your password." },
  ],
  navbar: [
    {
      element: 'header input[placeholder^="Search"]',
      title: "Find any student",
      description: "Type a name or roll number to jump straight to that student's page.",
      side: "bottom",
      align: "start",
    },
    BELL_STEP,
    LOGOUT_STEP,
    HELP_STEP,
  ],
  pages: ADMIN_PAGES,
};

const PARENT_PLAN: TourPlan = {
  home: "/parents",
  welcome: { title: `Welcome to ${BRAND.name}!`, description: `Here's a quick tour of your parent portal. ${REPLAY_HINT}` },
  sidebar: [
    { element: navLink("/parents"), title: "Dashboard", description: "Your child's attendance, marks and notices at a glance." },
    { element: navLink("/parents/attendance"), title: "Attendance", description: "When your child was present or absent. You also get an alert when they're marked absent." },
    { element: navLink("/parents/grades"), title: "Grades", description: "Your child's marks in each subject." },
    { element: navLink("/parents/report-cards"), title: "Report Cards", description: "Your child's report card for each term, ready to print." },
    { element: navLink("/parents/diary"), title: "Diary", description: "Homework and notes from your child's teachers." },
    { element: navLink("/parents/timetable"), title: "Timetable", description: "Your child's weekly class schedule." },
    { element: navLink("/parents/announcements"), title: "Announcements", description: "Notices from the college." },
    { element: navLink("/parents/fees"), title: "Payment Due", description: "Hostel and transport fees for your child." },
    { element: navLink("/parents/settings"), title: "Settings", description: "Change your password here." },
  ],
  navbar: [{ ...BELL_STEP, description: "Absence alerts and new announcements show up here." }, LOGOUT_STEP, HELP_STEP],
  pages: PARENT_PAGES,
};

const ACCOUNTANT_PLAN: TourPlan = {
  home: "/accounts",
  welcome: { title: `Welcome to ${BRAND.name}!`, description: `Here's a quick tour of the accounts office. ${REPLAY_HINT}` },
  sidebar: [
    { element: navLink("/accounts"), title: "Dashboard", description: "Shortcuts to the pages you use most." },
    { element: navLink("/accounts/finance"), title: "Student Fees", description: "Bill students, record payments and print receipts." },
    { element: navLink("/accounts/fees"), title: "Fees", description: "Hostel and transport dues." },
    { element: navLink("/accounts/settings"), title: "Settings", description: "Change your password here." },
  ],
  navbar: [BELL_STEP, LOGOUT_STEP, HELP_STEP],
  pages: ACCOUNTANT_PAGES,
};

const PLANS: Record<TourRole, TourPlan> = {
  accountant: ACCOUNTANT_PLAN,
  parent: PARENT_PLAN,
  student: STUDENT_PLAN,
  teacher: TEACHER_PLAN,
  admin: ADMIN_PLAN,
};

export function getTourPlan(role: TourRole): TourPlan {
  return IS_SCHOOL ? schoolPlan(PLANS[role]) : PLANS[role];
}

// Sentences where swapping single words isn't enough, because schools work differently there.
const SCHOOL_PHRASES: [RegExp, string][] = [
  [/1st to 4th year, with the semesters each one covers/g, "The classes in this stage"],
  [/branches \(departments like CSE or ECE\)/g, "stages (like Primary or Science)"],
  [/in the sections you mentor/g, "in the sections where you are class teacher"],
  [/CSE Year 2 Section 1/g, "Class 5 Section 1"],
  [/branch, year, section, subject, period and date/g, "stage, class, section and date"],
  [/Branch, Year and Section, then the Subject and Period/g, "Stage, Class and Section"],
];

function schoolText(text: string): string {
  return say(SCHOOL_PHRASES.reduce((result, [phrase, replacement]) => result.replace(phrase, replacement), text));
}

function schoolStep(step: TourStep): TourStep {
  return { ...step, title: schoolText(step.title), description: schoolText(step.description) };
}

function schoolPlan(plan: TourPlan): TourPlan {
  return {
    ...plan,
    welcome: schoolStep(plan.welcome),
    sidebar: plan.sidebar.map(schoolStep),
    navbar: plan.navbar.map(schoolStep),
    pages: plan.pages.map((page) => ({ ...page, intro: schoolStep(page.intro), steps: page.steps.map(schoolStep) })),
  };
}

/** How many path segments match exactly (so "/admin/teachers/[department]" beats "/admin/[branch]/[year]"), or -1. */
function matchScore(pattern: string, pathname: string): number {
  const patternParts = pattern.split("/");
  const pathParts = pathname.replace(/\/+$/, "").split("/");
  if (patternParts.length !== pathParts.length) return -1;
  let score = 0;
  for (let index = 0; index < patternParts.length; index++) {
    if (patternParts[index].startsWith("[")) continue;
    if (patternParts[index] !== pathParts[index]) return -1;
    score++;
  }
  return score;
}

export function findPageTour(plan: TourPlan, pathname: string): PageTour | null {
  let best: PageTour | null = null;
  let bestScore = -1;
  for (const page of plan.pages) {
    const score = matchScore(page.path, pathname);
    if (score > bestScore) {
      best = page;
      bestScore = score;
    }
  }
  return best;
}
