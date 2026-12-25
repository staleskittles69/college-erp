"use client";

import { useEffect, useRef, useState } from "react";

// Where a support link from the control panel lands. The ticket comes after the # so it is never part
// of a page request or a server log. It works once, for a minute.
export default function SupportPage() {
  const [error, setError] = useState("");
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const ticket = window.location.hash.slice(1);
    window.history.replaceState(null, "", "/support");
    if (!ticket) {
      setError("Open this page from the control panel.");
      return;
    }
    fetch("/api/platform/support", { method: "POST", headers: { Authorization: `Bearer ${ticket}` } })
      .then(async (response) => {
        if (response.ok) return window.location.replace("/admin");
        const result = await response.json().catch(() => ({}));
        setError(result.error ?? "Something went wrong. Please try again.");
      })
      .catch(() => setError("Network error. Please try again."));
  }, []);

  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
      <div className="w-full max-w-md rounded-xl border border-gray-200 bg-white p-8">
        <h1 className="text-lg font-semibold text-gray-900">{error ? "The visit couldn't start" : "Starting the support visit"}</h1>
        <p role="status" className="mt-2 text-sm text-gray-600">
          {error || "This takes a moment."}
        </p>
        {error && <p className="mt-2 text-sm text-gray-600">Links work once and only for a minute. Make a new one in the control panel.</p>}
      </div>
    </main>
  );
}
