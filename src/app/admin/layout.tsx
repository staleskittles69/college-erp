import { say } from "@/shared/institution";
import type { Metadata } from "next";
import { PortalShell } from "@/components/shell/PortalShell";

export const metadata: Metadata = {
  title: say("Admin Panel — College ERP"),
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <PortalShell role="admin">{children}</PortalShell>;
}
