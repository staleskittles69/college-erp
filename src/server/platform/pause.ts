import type { JwtPayload } from "@/lib/jwt";
import type { SiteStatus } from "@/models/PlatformConfig";
import type { SiteSettings } from "./settings";

// The control panel can pause a site. "View only": people can log in and read, but not change anything.
// "Suspended": nobody can use it. Neither touches any data, and both are undone from the panel.

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
export const isWrite = (method: string) => WRITE_METHODS.has(method);

const DEFAULT_MESSAGES: Record<Exclude<SiteStatus, "active">, string> = {
  viewOnly: "This site is view only for now. You can look at everything, but changes are switched off.",
  suspended: "This site is paused for now. Nothing has been deleted. Please contact your admin office.",
};

/** What people see while the site is paused, or null when it's active. */
export function pauseMessage({ status, message }: Pick<SiteSettings, "status" | "message">): string | null {
  return status === "active" ? null : message || DEFAULT_MESSAGES[status];
}

// Writes that still work in view only: logging in, picking a new password when the account has to,
// withdrawing support access and turning off phone notifications. (Logout isn't wrapped in route(), so it always works.)
function allowedInViewOnly(method: string, path: string, auth: JwtPayload | null): boolean {
  if (path === "/api/auth/login") return true;
  if (path === "/api/auth/change-password") return auth?.pwc === true;
  // An institution can always take back its permission for support visits.
  if (path === "/api/admin/support-access") return method === "DELETE";
  return path === "/api/push/subscribe" && method === "DELETE";
}

/** Why this API call is refused because of a pause, or null when it may go ahead. */
export function refusedByPause(settings: SiteSettings, method: string, path: string, auth: JwtPayload | null): string | null {
  if (settings.status === "suspended") return pauseMessage(settings);
  if (settings.status === "viewOnly" && isWrite(method) && !allowedInViewOnly(method, path, auth)) return pauseMessage(settings);
  return null;
}
