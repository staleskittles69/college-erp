import { say } from "@/shared/institution";
import type { Metadata } from "next";
import { PortalFrame } from "@/components/shell/PortalFrame";

export const metadata: Metadata = {
  title: say("Admin Panel — College ERP"),
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <PortalFrame role="admin">{children}</PortalFrame>;
}
