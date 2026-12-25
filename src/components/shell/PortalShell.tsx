"use client";

import { ReactNode, useState } from "react";
import { usePathname } from "next/navigation";
import type { Role } from "@/lib/authConfig";
import { ProductTour } from "@/components/ui/ProductTour";
import { useModules } from "@/contexts/ModulesContext";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { AdminStudentSearch } from "./AdminStudentSearch";
import { PortalNavbar } from "./PortalNavbar";
import { PortalSidebar } from "./PortalSidebar";
import { ModuleOffNotice } from "./ModuleOffNotice";
import { SupportBanner } from "./SupportBanner";
import { enabledItems, PORTALS } from "./nav";

// The frame around every page of a portal (student, teacher, admin): sidebar, top bar and the
// product tour. Each portal's layout.tsx renders it through <PortalFrame role="…">; per-portal differences
// (menu, titles, avatar link) are in ./nav.ts.
export function PortalShell({ role, notice, children }: { role: Role; /** Shown above every page, e.g. while the site is view only. */ notice?: string | null; children: ReactNode }) {
  const { pathEnabled } = useModules();
  const portal = { ...PORTALS[role], menu: enabledItems(PORTALS[role].menu, pathEnabled) };
  const pageEnabled = pathEnabled(usePathname() ?? portal.home);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, logout } = useCurrentUser();
  const name = user?.name || user?.email?.split("@")[0] || "";

  return (
    <div className="min-h-screen bg-gray-50">
      {/* "contents" leaves the layout alone; both bars disappear when a page is printed. */}
      <div className="contents print:hidden">
      <PortalSidebar
        portal={portal}
        collapsed={collapsed}
        onToggleCollapsed={() => setCollapsed((value) => !value)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        name={name}
        email={user?.email ?? ""}
      />
      </div>
      <div className={`flex flex-col min-h-screen transition-all duration-300 print:!ml-0 ${collapsed ? "md:ml-20" : "md:ml-64"}`}>
        <div className="contents print:hidden">
        <PortalNavbar
          portal={portal}
          name={name}
          onMenuClick={() => setMobileOpen(true)}
          onLogout={logout}
          leading={role === "admin" ? <AdminStudentSearch /> : undefined}
        />
        </div>
        {user?.supportEndsAt && <SupportBanner endsAt={user.supportEndsAt} onEnd={logout} />}
        {notice && (
          <p role="status" className="whitespace-pre-line border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900 sm:px-6 print:hidden">
            {notice}
          </p>
        )}
        <main className="flex-1 p-4 sm:p-6 print:p-0">
          {pageEnabled ? children : <ModuleOffNotice home={pathEnabled(portal.home) ? portal.home : null} />}
        </main>
      </div>
      {pageEnabled && <ProductTour role={role} />}
    </div>
  );
}
