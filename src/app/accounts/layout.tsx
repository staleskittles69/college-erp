import type { Metadata } from "next";
import { PortalFrame } from "@/components/shell/PortalFrame";
import { BRAND } from "@/shared/branding";

export const metadata: Metadata = { title: `Accounts — ${BRAND.name}` };

export default function AccountsLayout({ children }: { children: React.ReactNode }) {
  return <PortalFrame role="accountant">{children}</PortalFrame>;
}
