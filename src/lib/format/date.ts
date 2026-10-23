// Date display used across the portals. Everything is Indian English ("18 Oct 2026").
// An unreadable value is shown as it came, rather than as "Invalid Date".

type DateInput = string | number | Date;

function format(value: DateInput, options: Intl.DateTimeFormatOptions): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString("en-IN", options);
}

/** "18 Oct 2026", in the viewer's time zone. For moments: when a notice was posted, a test's date. */
export function formatDate(value: DateInput): string {
  return format(value, { day: "numeric", month: "short", year: "numeric" });
}

/** "18 Oct" — like formatDate without the year, for short upcoming lists. */
export function formatDayMonth(value: DateInput): string {
  return format(value, { day: "numeric", month: "short" });
}

/**
 * "18 Oct 2026" for a calendar date stored as UTC midnight (fee due dates, payment dates), read
 * in UTC so it never shifts a day in another time zone.
 */
export function formatCalendarDate(value: DateInput): string {
  return format(value, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** "just now", "5m ago", "3h ago", "2d ago". */
export function timeAgo(value: DateInput, now: number = Date.now()): string {
  const minutes = Math.floor((now - new Date(value).getTime()) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}
