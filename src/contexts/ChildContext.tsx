"use client";

import { createContext, ReactNode, useContext, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useFetch } from "@/hooks/useFetch";

export interface Child {
  id: string;
  name: string;
  rollNo: string;
  branch: string;
  year: number;
  section: string;
}

interface ChildState {
  childList: Child[];
  /** The child being viewed: the one in the address (?child=), else the last one viewed, else the first. */
  selected: Child | null;
  loading: boolean;
  error: boolean;
}

const ChildContext = createContext<ChildState | null>(null);

export function ChildProvider({ children }: { children: ReactNode }) {
  const { data: childList, loading, error } = useFetch<Child[]>("/api/parents/me/children", []);
  const requested = useSearchParams().get("child");
  const [lastViewed, setLastViewed] = useState<string | null>(null);

  const inAddress = childList.find((child) => child.id === requested);
  const selected = inAddress ?? childList.find((child) => child.id === lastViewed) ?? childList[0] ?? null;

  useEffect(() => {
    if (inAddress) setLastViewed(inAddress.id);
  }, [inAddress]);

  return <ChildContext.Provider value={{ childList, selected, loading, error }}>{children}</ChildContext.Provider>;
}

export function useChild(): ChildState {
  const state = useContext(ChildContext);
  if (!state) throw new Error("useChild must be used inside ChildProvider");
  return state;
}
