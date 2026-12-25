"use client";

import { createContext, ReactNode, useContext, useMemo } from "react";
import { isPathEnabled, ModuleId } from "@/shared/modules";

interface Modules {
  moduleEnabled: (id: ModuleId) => boolean;
  /** False for pages and APIs of modules this institution doesn't have. */
  pathEnabled: (href: string) => boolean;
}

const ModulesContext = createContext<Modules | null>(null);

/** Gives a portal's pages the modules that are switched on. Rendered by PortalFrame. */
export function ModulesProvider({ modules, children }: { modules: ModuleId[]; children: ReactNode }) {
  // A plain string, so the value only changes when the list really does.
  const key = modules.join(",");
  const value = useMemo<Modules>(() => {
    const enabled = new Set(key.split(",") as ModuleId[]);
    return { moduleEnabled: (id) => enabled.has(id), pathEnabled: (href) => isPathEnabled(enabled, href) };
  }, [key]);
  return <ModulesContext.Provider value={value}>{children}</ModulesContext.Provider>;
}

export function useModules(): Modules {
  const value = useContext(ModulesContext);
  if (!value) throw new Error("useModules() needs to be inside a portal (see PortalFrame)");
  return value;
}
