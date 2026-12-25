import { Suspense } from "react";
import { PortalFrame } from "@/components/shell/PortalFrame";
import { ChildProvider } from "@/contexts/ChildContext";

export default function ParentLayout({ children }: { children: React.ReactNode }) {
  return (
    <PortalFrame role="parent">
      <Suspense>
        <ChildProvider>{children}</ChildProvider>
      </Suspense>
    </PortalFrame>
  );
}
