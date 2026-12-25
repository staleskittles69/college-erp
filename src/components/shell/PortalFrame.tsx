import { ReactNode } from "react";
import { unstable_noStore as noStore } from "next/cache";
import type { Role } from "@/lib/authConfig";
import { ModulesProvider } from "@/contexts/ModulesContext";
import { getSettings, isConnected } from "@/server/platform/settings";
import { PortalShell } from "./PortalShell";

// What each portal's layout.tsx renders. Runs on the server: it looks up this institution's live
// settings and hands them to the pages.
export async function PortalFrame({ role, children }: { role: Role; children: ReactNode }) {
  // Copies connected to the control panel read their settings on each visit instead of fixing them into the build.
  if (isConnected()) noStore();
  const { modules } = await getSettings();
  return (
    <ModulesProvider modules={[...modules]}>
      <PortalShell role={role}>{children}</PortalShell>
    </ModulesProvider>
  );
}
