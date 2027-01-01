// The parts of the ERP an institution can have switched on or off, and the plans that bundle them.
// Two places can choose them:
//   - NEXT_PUBLIC_PLAN and NEXT_PUBLIC_EXTRA_MODULES (see .env.example), fixed when the site is built.
//     Leaving both out switches everything on.
//   - the control panel, for copies connected to it. Those settings live in the database, win over the
//     two above, and apply without a redeploy (see server/platform/settings.ts).
// Switching a module off hides its pages and refuses its APIs, but never deletes its data.
//
// Anything not listed here (students, teachers, classes, timetable, attendance, announcements,
// notifications, audit log, settings) is always on.
// Safe for the browser: no database or Node-only imports. These are only the rules; to ask whether a
// module is on, pages use useModules() and server code uses moduleEnabled() from server/platform/settings.ts.

import { IS_SCHOOL } from "./institution";

interface ModuleInfo {
  label: string;
  /** Only school copies have it, whatever the plan. */
  schoolOnly?: boolean;
  /** Pages and APIs that belong to this module, including everything under them. */
  paths: string[];
}

export const MODULES = {
  tests: {
    label: "Tests and marks",
    paths: [
      "/admin/tests",
      "/admin/marks",
      // Tests and assignments are the same records, so students see both on this page.
      "/student/assignments",
      "/student/grades",
      "/api/tests",
      "/api/admin/marks",
      "/teachers/marks",
      "/api/teachers/marks",
      "/api/admin/at-risk/backlogs",
      "/api/students/me/marks",
      "/parents/grades",
      "/api/parents/me/marks",
    ],
  },
  queries: {
    label: "Queries",
    paths: ["/admin/queries", "/teachers/queries", "/student/queries", "/api/queries"],
  },
  parents: {
    label: "Parent portal",
    paths: ["/parents", "/api/parents", "/api/admin/parents"],
  },
  reportCards: {
    label: "Report cards",
    schoolOnly: true,
    paths: [
      "/admin/report-cards",
      "/teachers/report-cards",
      "/student/report-cards",
      "/parents/report-cards",
      "/api/report-cards",
      "/api/students/me/report-cards",
      "/api/parents/me/report-cards",
    ],
  },
  diary: {
    label: "Homework diary",
    schoolOnly: true,
    paths: ["/teachers/diary", "/student/diary", "/parents/diary", "/api/diary", "/api/students/me/diary", "/api/parents/me/diary"],
  },
  admissions: {
    label: "Admissions",
    schoolOnly: true,
    paths: ["/admin/admissions", "/api/admin/admissions"],
  },
  classwork: {
    label: "Assignments and resources",
    paths: ["/teachers/assignments", "/teachers/resources", "/student/resources", "/api/resources", "/api/upload"],
  },
  leave: {
    label: "Staff leave and cover",
    paths: ["/admin/leave", "/teachers/leave", "/api/admin/leave", "/api/teachers/leave"],
  },
  messages: {
    label: "Staff messages",
    paths: ["/admin/messages", "/teachers/messages", "/api/messages", "/api/staff/directory"],
  },
  finance: {
    label: "Student fees",
    paths: ["/admin/finance", "/student/finance", "/parents/finance", "/accounts/finance", "/api/admin/finance", "/api/students/me/finance", "/api/parents/me/finance"],
  },
  forums: {
    label: "Forums",
    paths: ["/admin/forums", "/teachers/forums", "/student/forums", "/api/forums"],
  },
  gatePasses: {
    label: "Gate passes",
    paths: [
      "/admin/gate-passes",
      "/teachers/gate-passes",
      "/student/gate-pass",
      "/api/gate-passes",
      "/api/admin/gate-passes",
      "/api/teachers/gate-passes",
    ],
  },
  transport: {
    label: "Transport",
    paths: ["/admin/transport", "/student/transport", "/api/admin/transport", "/api/students/me/transport"],
  },
  hostel: {
    label: "Hostel",
    paths: ["/admin/hostel", "/student/hostel", "/api/admin/hostel", "/api/students/me/hostel"],
  },
} as const satisfies Record<string, ModuleInfo>;

export type ModuleId = keyof typeof MODULES;
export const MODULE_IDS = Object.keys(MODULES) as ModuleId[];

/** Pages shared by several modules: open while any one of them is on. */
const SHARED_PATHS: { path: string; anyOf: ModuleId[] }[] = [
  // Existing hostel/transport dues stay available when either module is enabled.
  { path: "/admin/fees", anyOf: ["hostel", "transport"] },
  { path: "/accounts/fees", anyOf: ["hostel", "transport"] },
  { path: "/student/fees", anyOf: ["hostel", "transport"] },
  { path: "/api/admin/fees", anyOf: ["hostel", "transport"] },
  { path: "/api/students/me/fees", anyOf: ["hostel", "transport"] },
  { path: "/parents/fees", anyOf: ["hostel", "transport"] },
  { path: "/api/parents/me/fees", anyOf: ["hostel", "transport"] },
];

const BASIC: ModuleId[] = ["tests", "queries"];
const STANDARD: ModuleId[] = [...BASIC, "parents", "reportCards", "diary", "classwork", "leave", "messages", "finance"];

export const PLANS: Record<"basic" | "standard" | "premium", ModuleId[]> = {
  basic: BASIC,
  standard: STANDARD,
  premium: [...STANDARD, "admissions", "forums", "gatePasses", "transport", "hostel"],
};

export type PlanName = keyof typeof PLANS;
export const PLAN_NAMES = Object.keys(PLANS) as PlanName[];

/** The modules a site has switched on. */
export type EnabledModules = ReadonlySet<ModuleId>;

/** Turns the two build settings into the modules they name. Throws on a name it doesn't know, so a typo stops the build. */
export function resolveModules(plan: string | undefined, extras: string | undefined): EnabledModules {
  const planName = plan?.trim() || "premium";
  if (!Object.keys(PLANS).includes(planName)) {
    throw new Error(`NEXT_PUBLIC_PLAN must be one of ${Object.keys(PLANS).join(", ")}, not "${planName}"`);
  }
  const names = (extras ?? "").split(",").map((name) => name.trim()).filter(Boolean);
  for (const name of names) {
    if (!Object.keys(MODULES).includes(name)) {
      throw new Error(`NEXT_PUBLIC_EXTRA_MODULES has an unknown module "${name}". Use: ${MODULE_IDS.join(", ")}`);
    }
  }
  return new Set([...PLANS[planName as PlanName], ...(names as ModuleId[])]);
}

/** Leaves out school-only modules in college copies, whatever the plan says. */
function allowedHere(ids: Iterable<ModuleId>): EnabledModules {
  return new Set([...ids].filter((id) => IS_SCHOOL || !(MODULES[id] as ModuleInfo).schoolOnly));
}

/** What the build settings switch on. Next only fills in NEXT_PUBLIC_ values when the full names are written out like this. */
export const BUILD_MODULES = allowedHere(resolveModules(process.env.NEXT_PUBLIC_PLAN, process.env.NEXT_PUBLIC_EXTRA_MODULES));

/**
 * What the control panel's settings switch on: the plan, plus added modules, minus removed ones.
 * Names this version doesn't know are skipped, so they can never switch something on by accident.
 */
export function modulesFor(settings: { plan: string; added: readonly string[]; removed: readonly string[] }): EnabledModules {
  const inPlan: readonly string[] = PLAN_NAMES.includes(settings.plan as PlanName) ? PLANS[settings.plan as PlanName] : [];
  return allowedHere(
    MODULE_IDS.filter((id) => (inPlan.includes(id) || settings.added.includes(id)) && !settings.removed.includes(id)),
  );
}

// Parts of a module that only school copies have. In colleges only an admin enters marks.
const SCHOOL_ONLY_PATHS = ["/teachers/marks", "/api/teachers/marks"];
const isUnder = (path: string, parent: string) => path === parent || path.startsWith(`${parent}/`);

const PATH_RULES = [
  ...MODULE_IDS.flatMap((id) => MODULES[id].paths.map((path) => ({ path: path as string, anyOf: [id] }))),
  ...SHARED_PATHS,
];

/**
 * False when a page or API belongs to a module that isn't in `enabled`. Every rule that matches must pass:
 * a parent's marks page needs both the parent portal and marks. Query strings are ignored.
 */
export function isPathEnabled(enabled: EnabledModules, href: string): boolean {
  const path = href.split(/[?#]/)[0];
  if (!IS_SCHOOL && SCHOOL_ONLY_PATHS.some((parent) => isUnder(path, parent))) return false;
  return PATH_RULES.filter((rule) => isUnder(path, rule.path)).every((rule) => rule.anyOf.some((id) => enabled.has(id)));
}
