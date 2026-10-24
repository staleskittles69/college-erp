"use client";

import { useEffect, useState } from "react";
import { BellRing, X } from "lucide-react";
import { usePush } from "@/hooks/usePush";

const DISMISSED_KEY = "push-banner-dismissed";

// Slim "get notified on this phone" strip under the navbar. Shown until notifications are on,
// blocked, or the user closes it. The bell dropdown has the same switch for later.
export function PushPromptBanner() {
  const { state, busy, turnOn } = usePush();
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    try {
      setDismissed(localStorage.getItem(DISMISSED_KEY) === "1");
    } catch {
      setDismissed(false);
    }
  }, []);

  function dismiss() {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISSED_KEY, "1");
    } catch {
      // Private browsing etc. It just shows again next visit.
    }
  }

  if (dismissed || state !== "off") return null;

  return (
    <div className="flex items-center gap-3 border-b border-orange-200 bg-orange-50 px-4 sm:px-6 py-2 text-sm text-orange-900">
      <BellRing size={16} className="shrink-0 text-orange-600" />
      <p className="flex-1 min-w-0">Get notified on this device when something needs you.</p>
      <button
        onClick={turnOn}
        disabled={busy}
        className="shrink-0 rounded-lg bg-orange-600 px-3 py-1 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-60 transition-colors"
      >
        {busy ? "Turning on…" : "Turn on"}
      </button>
      <button onClick={dismiss} className="shrink-0 rounded p-1 text-orange-700 hover:bg-orange-100" aria-label="Dismiss">
        <X size={15} />
      </button>
    </div>
  );
}
