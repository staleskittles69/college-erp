// Rules for student gate passes, shared by the API routes and the portal pages.
// Nothing here touches the database or Node-only modules, so pages can import it too.
import { collegeDateISO } from "@/lib/utils";
import { isISODate } from "@/lib/leave";

export type GatePassStatus = "pending_mentor" | "pending_admin" | "approved" | "rejected" | "cancelled";
// "expired" is never stored: a pending or approved pass whose day has ended shows as expired.
export type GatePassDisplayStatus = GatePassStatus | "expired";
export type GatePassState = "not_yet" | "active" | "expired";

export const GATE_PASS_REASON_MIN_LENGTH = 5;
export const GATE_PASS_REASON_MAX_LENGTH = 300;
export const GATE_PASS_NOTE_MAX_LENGTH = 300;
export const GATE_PASS_MAX_DAYS_AHEAD = 7;
export const GATE_PASS_MAX_REQUESTS_PER_DAY = 3;
// A pass starts working this long before the student's leave time.
export const GATE_PASS_OPENS_BEFORE_MINUTES = 30;
// The QR code on the pass is replaced this often, so a screenshot goes stale quickly.
export const GATE_PASS_QR_SLICE_SECONDS = 30;

// Statuses that still count as "this student has a pass for that day".
export const OPEN_GATE_PASS_STATUSES: GatePassStatus[] = ["pending_mentor", "pending_admin", "approved"];

// What the API sends to the pages for one pass.
export interface GatePassDecisionItem {
  approved: boolean;
  name: string;
  at: string;
  note: string;
  parentConfirmed: boolean;
  skippedMentor: boolean;
}

export interface GatePassItem {
  _id: string;
  userId: string;
  rollNo: string;
  studentName: string;
  branch: string;
  year: number;
  section: string;
  date: string;
  leaveTime: string;
  reason: string;
  status: GatePassDisplayStatus;
  source: "request" | "admin_direct";
  mentorName: string | null;
  mentorDecision: GatePassDecisionItem | null;
  adminDecision: GatePassDecisionItem | null;
  opensAt: string;
  closesAt: string;
  createdAt: string;
}

export interface ParentContact {
  label: string;
  name?: string;
  phone: string;
}

// A pass shown to a mentor or admin for a decision: who to call, and how often the student has gone out.
export interface GatePassReviewItem extends GatePassItem {
  contacts: ParentContact[];
  approvedThisMonth: number;
}

const TIME_FORMAT = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY_MS = 24 * 60 * 60 * 1000;

// India is always UTC+5:30 (no daylight saving), so college times can be written out with a fixed offset.
function collegeMoment(date: string, time: string): Date {
  return new Date(`${date}T${time}:00+05:30`);
}

// HH:mm in college time.
export function collegeTime(now: Date): string {
  return new Date(now.getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(11, 16);
}

export function addDays(date: string, days: number): string {
  return new Date(new Date(`${date}T00:00:00Z`).getTime() + days * DAY_MS).toISOString().slice(0, 10);
}

// Returns an error message for a student's request, or null when it's fine.
export function validateRequestInput(input: { date: unknown; leaveTime: unknown; reason: unknown }, now: Date): string | null {
  const { date, leaveTime, reason } = input;
  if (!isISODate(date)) return "Pick a valid date.";
  if (typeof leaveTime !== "string" || !TIME_FORMAT.test(leaveTime)) return "Pick a valid time.";
  if (typeof reason !== "string") return "Please give a reason.";

  const trimmed = reason.trim();
  if (trimmed.length < GATE_PASS_REASON_MIN_LENGTH) {
    return `Please explain your reason (at least ${GATE_PASS_REASON_MIN_LENGTH} characters).`;
  }
  if (trimmed.length > GATE_PASS_REASON_MAX_LENGTH) {
    return `Reason must be ${GATE_PASS_REASON_MAX_LENGTH} characters or fewer.`;
  }

  const today = collegeDateISO(now);
  if (date < today) return "That date has already passed.";
  if (date > addDays(today, GATE_PASS_MAX_DAYS_AHEAD)) {
    return `You can only ask up to ${GATE_PASS_MAX_DAYS_AHEAD} days ahead.`;
  }
  if (collegeMoment(date, leaveTime).getTime() <= now.getTime()) return "That time has already passed.";
  return null;
}

// When the pass starts working (30 minutes before the leave time) and when it stops (the end of that college day).
export function passWindow(date: string, leaveTime: string): { opensAt: Date; closesAt: Date } {
  const opensAt = new Date(collegeMoment(date, leaveTime).getTime() - GATE_PASS_OPENS_BEFORE_MINUTES * 60 * 1000);
  const closesAt = new Date(collegeMoment(date, "00:00").getTime() + DAY_MS);
  return { opensAt, closesAt };
}

// Whether an approved pass can be shown at the gate right now.
export function passState(pass: { date: string; leaveTime: string }, now: Date): GatePassState {
  const { opensAt, closesAt } = passWindow(pass.date, pass.leaveTime);
  if (now.getTime() >= closesAt.getTime()) return "expired";
  if (now.getTime() < opensAt.getTime()) return "not_yet";
  return "active";
}

export function displayStatus(pass: { status: GatePassStatus; date: string; leaveTime: string }, now: Date): GatePassDisplayStatus {
  if (OPEN_GATE_PASS_STATUSES.includes(pass.status) && passState(pass, now) === "expired") return "expired";
  return pass.status;
}

type Actor = "mentor" | "admin" | "student";
type Action = "approve" | "reject" | "cancel";

// The status a pass moves to when `actor` takes `action`, or null if that isn't allowed from `current`.
export function nextStatus(actor: Actor, action: Action, current: GatePassStatus): GatePassStatus | null {
  if (actor === "student") {
    return action === "cancel" && OPEN_GATE_PASS_STATUSES.includes(current) ? "cancelled" : null;
  }
  if (action === "cancel") return null;
  if (actor === "mentor") {
    if (current !== "pending_mentor") return null;
    return action === "approve" ? "pending_admin" : "rejected";
  }
  // The admin can decide at either stage, so a request isn't stuck when a mentor is away.
  if (current !== "pending_mentor" && current !== "pending_admin") return null;
  return action === "approve" ? "approved" : "rejected";
}

export const GATE_PASS_STATUS_LABEL: Record<GatePassDisplayStatus, string> = {
  pending_mentor: "Waiting for mentor",
  pending_admin: "Waiting for admin",
  approved: "Approved",
  rejected: "Rejected",
  cancelled: "Cancelled",
  expired: "Expired",
};

export const GATE_PASS_STATUS_STYLE: Record<GatePassDisplayStatus, string> = {
  pending_mentor: "bg-amber-100 text-amber-700",
  pending_admin: "bg-blue-100 text-blue-700",
  approved: "bg-green-100 text-green-700",
  rejected: "bg-red-100 text-red-700",
  cancelled: "bg-gray-100 text-gray-600",
  expired: "bg-gray-100 text-gray-500",
};

// "14:30" → "2:30 PM"
export function formatLeaveTime(time: string): string {
  const [hours, minutes] = time.split(":").map(Number);
  const suffix = hours >= 12 ? "PM" : "AM";
  return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${suffix}`;
}

// "2026-10-18" → "Sun, 18 Oct"
export function formatPassDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-IN", {
    weekday: "short", day: "numeric", month: "short", timeZone: "UTC",
  });
}
