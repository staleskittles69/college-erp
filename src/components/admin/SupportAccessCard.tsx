"use client";

import { useState } from "react";
import { LifeBuoy } from "lucide-react";
import { useFetch } from "@/hooks/useFetch";

interface SupportAccess {
  connected: boolean;
  allowedUntil: string | null;
  allowedBy: string | null;
}

const NONE: SupportAccess = { connected: false, allowedUntil: null, allowedBy: null };

// Settings card: lets the ERP's support team look at this site for a day. Hidden in a copy that isn't
// connected to a control panel, because nobody could visit it.
export default function SupportAccessCard({ className = "" }: { className?: string }) {
  const { data } = useFetch<SupportAccess>("/api/admin/support-access", NONE);
  const [changed, setChanged] = useState<SupportAccess | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const access = changed ?? data;
  if (!access.connected) return null;

  async function send(method: "POST" | "DELETE") {
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/admin/support-access", { method });
      const result = await response.json().catch(() => ({}));
      if (response.ok) setChanged(result);
      else setError(result.error ?? "Something went wrong. Please try again.");
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const until = access.allowedUntil && new Date(access.allowedUntil).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
  return (
    <div className={`rounded-xl border border-gray-200 bg-white p-6 ${className}`}>
      <div className="mb-4 flex items-start gap-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orange-50">
          <LifeBuoy size={16} className="text-orange-600" />
        </div>
        <div>
          <h2 className="text-sm font-semibold text-gray-800">Support access</h2>
          <p className="text-xs text-gray-500">
            Let the ERP support team see this site as an admin does, student records included. They can&apos;t change anything. Each visit
            lasts 30 minutes at most and is listed in your audit log.
          </p>
        </div>
      </div>
      <p role="status" className="mb-3 text-sm text-gray-700">
        {until ? `Allowed until ${until} by ${access.allowedBy}.` : "Not allowed."}
      </p>
      {error && <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => send(until ? "DELETE" : "POST")}
          disabled={saving}
          className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:opacity-60"
        >
          {saving ? "Saving…" : until ? "Withdraw access" : "Allow for 24 hours"}
        </button>
      </div>
    </div>
  );
}
