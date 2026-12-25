import { PortalFrame } from "@/components/shell/PortalFrame";

export default function TeacherLayout({ children }: { children: React.ReactNode }) {
  return <PortalFrame role="teacher">{children}</PortalFrame>;
}
