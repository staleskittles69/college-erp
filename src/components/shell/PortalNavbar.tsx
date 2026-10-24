"use client";

import { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, Menu } from "lucide-react";
import { NotificationBell } from "@/components/ui/NotificationBell";
import { TourButton } from "@/components/ui/TourButton";
import { PushPromptBanner } from "@/components/shared/PushPromptBanner";
import { PortalConfig, pageTitle } from "./nav";

interface PortalNavbarProps {
  portal: PortalConfig;
  name: string;
  onMenuClick: () => void;
  onLogout: () => void;
  /** Replaces the page title on the left (the admin portal shows its student search there). */
  leading?: ReactNode;
}

// Top bar shared by all three portals: menu button (phones), page title or a portal-specific
// control, the tour and notification buttons, the user's avatar, and logout. Below it, the
// "turn on phone notifications" banner.
export function PortalNavbar({ portal, name, onMenuClick, onLogout, leading }: PortalNavbarProps) {
  const pathname = usePathname() ?? "";
  const initial = (name || portal.roleLabel).charAt(0).toUpperCase();
  const avatarClass = "h-9 w-9 rounded-full bg-orange-600 text-white flex items-center justify-center text-sm font-bold ml-1 shrink-0";

  return (
    <>
      <header className="sticky top-0 z-30 flex h-16 w-full items-center justify-between gap-3 border-b border-gray-200 bg-white px-4 sm:px-6 shadow-sm">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <button
            onClick={onMenuClick}
            className="md:hidden -ml-1 mr-1 p-2 text-gray-500 hover:bg-gray-100 hover:text-gray-900 rounded-lg transition-colors shrink-0"
            aria-label="Open menu"
          >
            <Menu size={20} />
          </button>
          {leading ?? (
            <>
              <div className="w-1 h-5 rounded-full bg-orange-600 shrink-0 hidden sm:block" />
              <h1 className="text-base font-semibold text-gray-800 truncate">{pageTitle(portal, pathname)}</h1>
            </>
          )}
        </div>

        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <TourButton />
          <NotificationBell portalBasePath={portal.home} />
          {portal.profileHref ? (
            <Link href={portal.profileHref} className={`${avatarClass} hover:bg-orange-700 hover:ring-2 hover:ring-orange-300 hover:ring-offset-1 transition-all`} aria-label="Profile">
              {initial}
            </Link>
          ) : (
            <div className={avatarClass} title={name || undefined}>
              {initial}
            </div>
          )}
          <button
            onClick={onLogout}
            className="flex items-center gap-1.5 rounded-lg px-2.5 sm:px-3 py-1.5 text-sm text-gray-500 hover:bg-red-50 hover:text-red-600 transition-colors ml-1"
            aria-label="Logout"
          >
            <LogOut size={15} />
            <span className="hidden sm:inline">Logout</span>
          </button>
        </div>
      </header>
      <PushPromptBanner />
    </>
  );
}
