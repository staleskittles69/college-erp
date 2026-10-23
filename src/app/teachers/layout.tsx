import { PortalShell } from "@/components/shell/PortalShell";

export default function TeacherLayout({ children }: { children: React.ReactNode }) {
  return <PortalShell role="teacher">{children}</PortalShell>;
}
