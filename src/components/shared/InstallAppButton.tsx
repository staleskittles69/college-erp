"use client";

import { useEffect, useState } from "react";
import { Download } from "lucide-react";

// Chrome/Edge/Samsung Internet hand us this event when the site can be installed.
type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

declare global {
  interface Window { __installPrompt?: InstallPromptEvent | null }
}

// "Install app" button. Android/desktop Chrome show the real install popup; iPhones have no
// popup, so we show the Share → Add to Home Screen steps instead. Hidden once installed.
export default function InstallAppButton() {
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null);
  const [mode, setMode] = useState<"hidden" | "prompt" | "ios" | "manual">("hidden");
  const [showHelp, setShowHelp] = useState(false);

  useEffect(() => {
    const installed = window.matchMedia("(display-mode: standalone)").matches
      || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (installed) return;

    const ua = navigator.userAgent;
    const isIos = /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
    const isPhone = isIos || /Android/.test(ua);

    // The layout script may have caught the event before this component loaded.
    if (window.__installPrompt) { setPromptEvent(window.__installPrompt); setMode("prompt"); }
    else if (isIos) setMode("ios");
    else if (isPhone) setMode("manual");

    function onPrompt(e: Event) {
      e.preventDefault();
      setPromptEvent(e as InstallPromptEvent);
      setMode("prompt");
    }
    function onInstalled() { setMode("hidden"); }
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  async function handleClick() {
    if (mode !== "prompt" || !promptEvent) { setShowHelp((v) => !v); return; }
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    // The browser only lets each event be used once.
    window.__installPrompt = null;
    setPromptEvent(null);
    if (outcome === "accepted") setMode("hidden");
  }

  if (mode === "hidden") return null;

  return (
    <div className="mt-6">
      <button
        type="button"
        onClick={handleClick}
        className="w-full flex items-center justify-center gap-2 rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 text-sm font-semibold text-orange-700 transition-colors hover:bg-orange-100"
      >
        <Download size={16} />
        Install app
      </button>
      {showHelp && (
        <p className="mt-2 rounded-xl bg-gray-50 px-4 py-3 text-xs leading-relaxed text-gray-600">
          {mode === "ios"
            ? <>In Safari, tap the <strong>Share</strong> button (square with an arrow), then <strong>Add to Home Screen</strong>.</>
            : <>Open the browser menu (<strong>⋮</strong>), then tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</>}
        </p>
      )}
    </div>
  );
}
