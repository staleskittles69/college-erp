import { describe, expect, it } from "vitest";
import { formatCalendarDate, formatDate, formatDayMonth, timeAgo } from "./date";

describe("date formatting", () => {
  it("formats moments and calendar dates the Indian way", () => {
    expect(formatDate("2026-10-18T12:00:00Z")).toBe("18 Oct 2026");
    expect(formatDayMonth("2026-10-18T12:00:00Z")).toBe("18 Oct");
    // UTC midnight stays on its own day whatever the viewer's time zone.
    expect(formatCalendarDate("2026-11-15T00:00:00.000Z")).toBe("15 Nov 2026");
  });

  it("shows unreadable input as it came", () => {
    expect(formatDate("not a date")).toBe("not a date");
  });

  it("describes how long ago something happened", () => {
    const now = Date.parse("2026-10-23T12:00:00Z");
    expect(timeAgo("2026-10-23T11:59:40Z", now)).toBe("just now");
    expect(timeAgo("2026-10-23T11:55:00Z", now)).toBe("5m ago");
    expect(timeAgo("2026-10-23T09:00:00Z", now)).toBe("3h ago");
    expect(timeAgo("2026-10-21T12:00:00Z", now)).toBe("2d ago");
  });
});
