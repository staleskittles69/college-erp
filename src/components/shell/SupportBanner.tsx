"use client";

import { useEffect } from "react";

/** Shown on every page of a support visit. Ends the visit itself just before its time is up. */
export function SupportBanner({ endsAt, onEnd }: { endsAt: string; onEnd: () => void }) {
  useEffect(() => {
    // Slightly early, while the session can still record that it ended.
    const timer = setTimeout(onEnd, Math.max(0, new Date(endsAt).getTime() - Date.now() - 5000));
    return () => clearTimeout(timer);
  }, [endsAt, onEnd]);

  const time = new Date(endsAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-2 bg-gray-900 px-4 py-2.5 text-sm text-white sm:px-6 print:hidden">
      <span>Support visit, view only. Ends at {time}.</span>
      <button type="button" onClick={onEnd} className="rounded-md border border-white/40 px-3 py-1 font-medium hover:bg-white/10">
        End visit
      </button>
    </div>
  );
}
