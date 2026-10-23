import { PortalShell } from "@/components/shell/PortalShell";

export default function StudentLayout({ children }: { children: React.ReactNode }) {
  return <PortalShell role="student">{children}</PortalShell>;
}
