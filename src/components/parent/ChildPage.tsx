"use client";

import { Fragment, ReactNode, useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Users } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { useChild, type Child } from "@/contexts/ChildContext";
import { classLabel } from "@/lib/academics";
import { say } from "@/shared/institution";

/** A page about one child, with a picker above it when the parent has more than one. */
export function ChildPage({ children }: { children: (child: Child) => ReactNode }) {
  const { childList, selected, loading, error } = useChild();
  const router = useRouter();
  const pathname = usePathname();
  const requested = useSearchParams().get("child");
  const selectedId = selected?.id;

  // Keep the child in the address, so a refresh or a saved link shows the same one.
  useEffect(() => {
    if (selectedId && requested !== selectedId) router.replace(`${pathname}?child=${selectedId}`, { scroll: false });
  }, [selectedId, requested, pathname, router]);

  if (loading) return <div className="h-40 rounded-xl bg-gray-100 animate-pulse" />;
  if (!selected) {
    return (
      <EmptyState
        icon={<Users size={30} />}
        title={error ? "Couldn't load your children" : "No child linked to this login"}
        subtitle={error ? "Check your connection and refresh the page." : say("Please contact the college office.")}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 print:hidden" data-tour="child-picker">
        {childList.length > 1 ? (
          childList.map((child) => (
            <button
              key={child.id}
              type="button"
              aria-pressed={child.id === selectedId}
              onClick={() => router.replace(`${pathname}?child=${child.id}`, { scroll: false })}
              className={`rounded-lg border px-4 py-2 text-left text-sm transition-colors ${
                child.id === selectedId ? "border-orange-600 bg-orange-50 text-orange-800" : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
              }`}
            >
              <span className="block font-medium">{child.name}</span>
              <span className="block text-xs text-gray-500">{classLabel(child.year)}, {child.section}</span>
            </button>
          ))
        ) : (
          <p className="text-sm text-gray-600">
            <span className="font-medium text-gray-900">{selected.name}</span>
            {` · ${classLabel(selected.year)}, ${selected.section} · Roll no. ${selected.rollNo}`}
          </p>
        )}
      </div>
      {/* The key clears the page when the child changes, so one child's records never show under another's name. */}
      <Fragment key={selectedId}>{children(selected)}</Fragment>
    </div>
  );
}
