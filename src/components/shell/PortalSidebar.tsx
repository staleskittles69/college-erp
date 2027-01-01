"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { ChevronLeft, Menu, X } from "lucide-react";
import { BRAND } from "@/shared/branding";
import { PortalConfig, isActive } from "./nav";

interface PortalSidebarProps {
  portal: PortalConfig;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  name: string;
  email: string;
}

// Fixed left menu: a slide-out drawer on phones, collapsible to icons on desktop. The product tour
// finds menu entries by `aside a[href="…"]`, so keep them plain links inside the <aside>.
export function PortalSidebar({ portal, collapsed, onToggleCollapsed, mobileOpen, onCloseMobile, name, email }: PortalSidebarProps) {
  const pathname = usePathname() ?? "";
  const displayName = name || portal.roleLabel;

  return (
    <>
      {mobileOpen && <div className="fixed inset-0 z-30 bg-black/40 md:hidden" onClick={onCloseMobile} />}

      <aside
        className={`fixed left-0 top-0 z-40 h-screen bg-white border-r border-gray-200 transition-all duration-300 flex flex-col shadow-sm w-64 ${
          collapsed ? "md:w-20" : "md:w-64"
        } ${mobileOpen ? "translate-x-0" : "-translate-x-full"} md:translate-x-0`}
      >
        <div className="flex h-16 items-center shrink-0 border-b border-gray-200 px-4">
          {collapsed && (
            <button
              onClick={onToggleCollapsed}
              className="hidden md:mx-auto md:flex rounded-lg p-1.5 text-slate-400 hover:bg-gray-100 hover:text-slate-900 transition-colors"
              aria-label="Expand sidebar"
            >
              <Menu size={20} />
            </button>
          )}
          <div className={`items-center w-full flex ${collapsed ? "md:hidden" : ""}`}>
            <div className="flex items-center gap-2.5 flex-1 min-w-0">
              <Image src={BRAND.logoUrl} alt="" width={28} height={28} className="h-7 w-7 rounded-md object-contain shrink-0" priority />
              <span className="text-slate-900 font-bold text-base tracking-tight truncate">{BRAND.name}</span>
            </div>
            <button
              onClick={onToggleCollapsed}
              className="hidden md:flex rounded-lg p-1.5 text-slate-400 hover:bg-gray-100 hover:text-slate-900 transition-colors shrink-0"
              aria-label="Collapse sidebar"
            >
              <ChevronLeft size={18} />
            </button>
            <button
              onClick={onCloseMobile}
              className="md:hidden rounded-lg p-1.5 text-slate-400 hover:bg-gray-100 hover:text-slate-900 transition-colors shrink-0"
              aria-label="Close menu"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-0.5">
          {portal.menu.map((item) => {
            const active = isActive(item, pathname);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onCloseMobile}
                title={collapsed ? item.label : undefined}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 transition-all group ${
                  active ? "bg-orange-50 text-orange-600 font-semibold" : "text-slate-500 hover:bg-gray-50 hover:text-slate-900"
                } ${collapsed ? "md:justify-center" : ""}`}
              >
                <Icon size={18} className="shrink-0 transition-transform group-hover:scale-110" />
                <span className={`font-medium text-sm truncate ${collapsed ? "md:hidden" : ""}`}>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className={`px-4 py-4 border-t border-gray-200 shrink-0 ${collapsed ? "md:hidden" : ""}`}>
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-orange-100 flex items-center justify-center text-orange-600 text-xs font-bold shrink-0">
              {displayName[0].toUpperCase()}
            </div>
            <div className="overflow-hidden">
              <p className="text-slate-900 text-sm font-medium truncate">{displayName}</p>
              <p className="text-slate-400 text-xs truncate">{email || portal.roleLabel}</p>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
