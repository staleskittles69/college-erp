// Per-page tours for the parent portal. The data-tour="…" markers these point at live in each page's JSX.
import type { PageTour } from "../tour-steps";
import { tourTarget } from "./shared";

export const PARENT_PAGES: PageTour[] = [
  {
    path: "/parents",
    intro: { title: "Your Dashboard", description: "How your child is doing, at a glance." },
    steps: [
      { element: tourTarget("child-picker"), title: "Your child", description: "Whose records you're looking at. With more than one child here, click a name to switch.", optional: true },
      { element: tourTarget("parent-attendance"), title: "Attendance", description: "How often your child has been present. It turns red below 75%.", optional: true },
      { element: tourTarget("parent-fees"), title: "Fees due", description: "Hostel and transport fees still to be paid at the accounts office.", optional: true },
      { element: tourTarget("parent-marks"), title: "Marks", description: "Some of the marks entered so far. “View all” shows every subject.", optional: true },
      { element: tourTarget("parent-notices"), title: "Announcements", description: "The latest notices from the college for your child.", optional: true },
    ],
  },
];
