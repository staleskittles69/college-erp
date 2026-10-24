"use client";

import { BellRing, CheckCircle } from "lucide-react";
import { usePush } from "@/hooks/usePush";

function isIphone() {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
}

// Settings card: turn phone notifications on or off for this device. Same switch as the bell
// dropdown and the banner (they stay in sync), plus help when the device can't or won't allow them.
export default function PushSettingsCard({ className = "" }: { className?: string }) {
  const { state, busy, turnOn, turnOff } = usePush();

  if (state === null) return null;

  return (
    <div className={`rounded-xl border border-gray-200 bg-white shadow-sm p-6 ${className}`}>
      <div className="flex items-center gap-3 mb-4">
        <div className="w-8 h-8 bg-orange-50 rounded-lg flex items-center justify-center">
          <BellRing size={16} className="text-orange-600" />
        </div>
        <div>
          <h2 className="font-semibold text-gray-800 text-sm">Phone notifications</h2>
          <p className="text-xs text-gray-500">
            Get a notification on this device when something needs you, even when the app is closed.
          </p>
        </div>
      </div>

      {state === "on" && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-green-600 text-sm">
            <CheckCircle size={15} />
            On for this device
          </p>
          <button
            type="button"
            onClick={turnOff}
            disabled={busy}
            className="px-4 py-2 border border-gray-200 text-gray-700 text-sm rounded-lg hover:bg-gray-50 transition-colors font-medium disabled:opacity-60"
          >
            {busy ? "Turning off…" : "Turn off"}
          </button>
        </div>
      )}

      {state === "off" && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={turnOn}
            disabled={busy}
            className="px-4 py-2 bg-orange-600 text-white text-sm rounded-lg hover:bg-orange-700 transition-colors font-medium disabled:opacity-60"
          >
            {busy ? "Turning on…" : "Turn on notifications"}
          </button>
        </div>
      )}

      {state === "blocked" && (
        <p className="text-sm text-gray-600 bg-gray-50 rounded-lg px-3 py-2">
          Notifications are blocked for this site. Tap the lock or settings icon next to the web address, allow
          Notifications, then reload this page.
        </p>
      )}

      {state === "unsupported" && (
        <p className="text-sm text-gray-600 bg-gray-50 rounded-lg px-3 py-2">
          {isIphone()
            ? "On iPhone, first add this app to your Home Screen (Share → Add to Home Screen), then open it from there and come back to this page."
            : "This browser can't show notifications. Try Chrome, or install the app from the login page."}
        </p>
      )}
    </div>
  );
}
