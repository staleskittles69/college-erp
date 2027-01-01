import { IS_SCHOOL, TERMS } from "@/shared/institution";
import {
  ArrowUpCircle,
  BedDouble,
  Bell,
  BookOpen,
  Building2,
  Bus,
  CalendarCheck,
  CalendarDays,
  CalendarOff,
  ClipboardList,
  DoorOpen,
  FileText,
  Coins,
  FileUp,
  GraduationCap,
  Hash,
  Inbox,
  LayoutDashboard,
  Library,
  ListChecks,
  LucideIcon,
  MessageSquare,
  NotebookPen,
  PenLine,
  Settings,
  User,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import type { Role } from "@/lib/authConfig";

// The menu, page titles and look of each portal. Everything the portals share lives in
// PortalShell; anything that differs between them belongs here.

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Only highlight on this exact path (dashboards), not on every page under it. */
  exact?: boolean;
  /** Left out of the menu in college copies. */
  schoolOnly?: boolean;
}

export interface PortalConfig {
  home: string;
  /** Shown in the sidebar footer and as the fallback name. */
  roleLabel: string;
  /** Every item; PortalShell drops the ones that are switched off. */
  menu: NavItem[];
  /** Header titles by path prefix, most specific first. Pages not listed fall back to `defaultTitle`. */
  titles: [prefix: string, title: string][];
  defaultTitle: string;
  /** Where clicking the avatar goes, if anywhere. */
  profileHref?: string;
}

/** Drops menu items of modules this institution doesn't have. `pathEnabled` comes from useModules(). */
export const enabledItems = (menu: NavItem[], pathEnabled: (href: string) => boolean) =>
  menu.filter((item) => pathEnabled(item.href) && (IS_SCHOOL || !item.schoolOnly));

const titlesFromMenu = (menu: NavItem[], overrides: Record<string, string> = {}): [string, string][] => {
  const home = menu[0].href;
  // Pages not in the menu that still need a title: the full notifications list (opened from the bell).
  const offMenu: [string, string][] = [[`${home}/notifications`, "Notifications"]];
  return [...menu.map((item): [string, string] => [item.href, overrides[item.href] ?? item.label]), ...offMenu].sort(
    ([a], [b]) => b.length - a.length
  );
};

const STUDENT_MENU: NavItem[] = [
  { href: "/student", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/student/courses", label: "Courses", icon: BookOpen },
  { href: "/student/assignments", label: "Assignments", icon: ClipboardList },
  { href: "/student/attendance", label: "Attendance", icon: CalendarCheck },
  { href: "/student/grades", label: "Grades", icon: GraduationCap },
  { href: "/student/report-cards", label: "Report Cards", icon: FileText },
  { href: "/student/diary", label: "Diary", icon: NotebookPen },
  { href: "/student/announcements", label: "Announcements", icon: Bell },
  { href: "/student/timetable", label: "Timetable", icon: CalendarDays },
  { href: "/student/queries", label: "Queries", icon: MessageSquare },
  { href: "/student/forums", label: "Forums", icon: Hash },
  { href: "/student/resources", label: "Resources", icon: Library },
  { href: "/student/transport", label: "Transport", icon: Bus },
  { href: "/student/hostel", label: "Hostel", icon: BedDouble },
  { href: "/student/fees", label: "Payment Due", icon: Wallet },
  { href: "/student/finance", label: "Student Fees", icon: Coins },
  { href: "/student/gate-pass", label: "Gate Pass", icon: DoorOpen },
  { href: "/student/profile", label: "Profile", icon: User },
  { href: "/student/settings", label: "Settings", icon: Settings },
];

const TEACHER_MENU: NavItem[] = [
  { href: "/teachers", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/teachers/students", label: "Students", icon: Users },
  { href: "/teachers/attendance", label: "Attendance", icon: CalendarCheck },
  { href: "/teachers/marks", label: "Marks", icon: PenLine },
  { href: "/teachers/report-cards", label: "Report Cards", icon: FileText },
  { href: "/teachers/diary", label: "Diary", icon: NotebookPen },
  { href: "/teachers/timetable", label: "Timetable", icon: CalendarDays },
  { href: "/teachers/assignments", label: "Assignments", icon: ClipboardList },
  { href: "/teachers/notices", label: "Notices", icon: Bell },
  { href: "/teachers/queries", label: "Queries", icon: Inbox },
  { href: "/teachers/forums", label: "Forums", icon: Hash },
  { href: "/teachers/messages", label: "Messages", icon: MessageSquare },
  { href: "/teachers/resources", label: "Resources", icon: Library },
  { href: "/teachers/leave", label: "Leave", icon: CalendarOff },
  { href: "/teachers/gate-passes", label: "Gate Passes", icon: DoorOpen },
  { href: "/teachers/settings", label: "Settings", icon: Settings },
];

const ADMIN_MENU: NavItem[] = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/admin/branches", label: TERMS.branches, icon: Building2 },
  { href: "/admin/students", label: "Students", icon: Users },
  { href: "/admin/admissions", label: "Admissions", icon: UserPlus },
  { href: "/admin/teachers", label: "Teachers", icon: GraduationCap },
  { href: "/admin/import", label: "Import", icon: FileUp },
  { href: "/admin/tests", label: "Schedule Tests", icon: ListChecks },
  { href: "/admin/announcements", label: "Announcements", icon: Bell },
  { href: "/admin/timetable", label: "Timetable", icon: CalendarDays },
  { href: "/admin/attendance", label: "Attendance", icon: CalendarCheck },
  { href: "/admin/report-cards", label: "Report Cards", icon: FileText },
  { href: "/admin/queries", label: "Queries", icon: Inbox },
  { href: "/admin/leave", label: "Leave Requests", icon: CalendarOff },
  { href: "/admin/gate-passes", label: "Gate Passes", icon: DoorOpen },
  { href: "/admin/transport", label: "Transport", icon: Bus },
  { href: "/admin/hostel", label: "Hostel", icon: BedDouble },
  { href: "/admin/fees", label: "Fees", icon: Wallet },
  { href: "/admin/finance", label: "Student Fees", icon: Coins },
  { href: "/admin/forums", label: "Forums", icon: Hash },
  { href: "/admin/messages", label: "Messages", icon: MessageSquare },
  { href: "/admin/year-end", label: "Year End", icon: ArrowUpCircle, schoolOnly: true },
  { href: "/admin/audit-logs", label: "Audit Logs", icon: ClipboardList },
  { href: "/admin/settings", label: "Settings", icon: Settings },
];

const PARENT_MENU: NavItem[] = [
  { href: "/parents", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/parents/attendance", label: "Attendance", icon: CalendarCheck },
  { href: "/parents/grades", label: "Grades", icon: GraduationCap },
  { href: "/parents/report-cards", label: "Report Cards", icon: FileText },
  { href: "/parents/diary", label: "Diary", icon: NotebookPen },
  { href: "/parents/timetable", label: "Timetable", icon: CalendarDays },
  { href: "/parents/announcements", label: "Announcements", icon: Bell },
  { href: "/parents/fees", label: "Payment Due", icon: Wallet },
  { href: "/parents/finance", label: "Student Fees", icon: Coins },
  { href: "/parents/settings", label: "Settings", icon: Settings },
];

const ACCOUNTANT_MENU: NavItem[] = [
  { href: "/accounts", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/accounts/finance", label: "Student Fees", icon: Coins },
  { href: "/accounts/fees", label: "Fees", icon: Wallet },
  { href: "/accounts/settings", label: "Settings", icon: Settings },
];

export const PORTALS: Record<Role, PortalConfig> = {
  accountant: {
    home: "/accounts",
    roleLabel: "Accountant",
    menu: ACCOUNTANT_MENU,
    titles: titlesFromMenu(ACCOUNTANT_MENU),
    defaultTitle: "Accounts",
  },
  parent: {
    home: "/parents",
    roleLabel: "Parent",
    menu: PARENT_MENU,
    titles: titlesFromMenu(PARENT_MENU),
    defaultTitle: "Parent Portal",
  },
  student: {
    home: "/student",
    roleLabel: "Student",
    menu: STUDENT_MENU,
    titles: titlesFromMenu(STUDENT_MENU, { "/student/forums": "Chat with other students. Teachers may drop in to help." }),
    defaultTitle: "Student Portal",
    profileHref: "/student/profile",
  },
  teacher: {
    home: "/teachers",
    roleLabel: "Teacher",
    menu: TEACHER_MENU,
    titles: titlesFromMenu(TEACHER_MENU),
    defaultTitle: "Teacher Portal",
  },
  admin: {
    home: "/admin",
    roleLabel: "Admin",
    menu: ADMIN_MENU,
    titles: titlesFromMenu(ADMIN_MENU),
    defaultTitle: "Admin Panel",
  },
};

export function pageTitle(portal: PortalConfig, pathname: string): string {
  const match = portal.titles.find(([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  return match?.[1] ?? portal.defaultTitle;
}

export function isActive(item: NavItem, pathname: string): boolean {
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
}
