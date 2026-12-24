import { Suspense } from "react";
import { PortalShell } from "@/components/shell/PortalShell";
import { ChildProvider } from "@/contexts/ChildContext";

export default function ParentLayout({ children }: { children: React.ReactNode }) {
  return (
    <PortalShell role="parent">
      <Suspense>
        <ChildProvider>{children}</ChildProvider>
      </Suspense>
    </PortalShell>
  );
}
