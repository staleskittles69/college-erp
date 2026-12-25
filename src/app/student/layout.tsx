import { PortalFrame } from "@/components/shell/PortalFrame";

export default function StudentLayout({ children }: { children: React.ReactNode }) {
  return <PortalFrame role="student">{children}</PortalFrame>;
}
