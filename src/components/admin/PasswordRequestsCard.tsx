"use client";

import { useState } from "react";
import { KeyRound } from "lucide-react";
import { OneTimePassword } from "@/components/admin/OneTimePassword";
import { useFetch } from "@/hooks/useFetch";
import { messageOf, sendJson } from "@/lib/sendJson";

interface PasswordRequest {
  userId: string;
  name: string;
  login: string;
  role: string;
  requestedAt: string;
}

const NONE: PasswordRequest[] = [];

// Settings card: people who used "Forgot password?" and couldn't be emailed a link.
export default function PasswordRequestsCard({ className = "" }: { className?: string }) {
  const { data, loading, error: loadError, refetch } = useFetch<PasswordRequest[]>("/api/admin/password-requests", NONE);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [made, setMade] = useState<{ name: string; password: string } | null>(null);

  async function act(person: PasswordRequest, method: "POST" | "DELETE") {
    setBusy(true);
    setError("");
    try {
      const result = await sendJson<{ plainPassword?: string }>(`/api/admin/password-requests/${person.userId}`, method);
      if (result.plainPassword) setMade({ name: person.name, password: result.plainPassword });
      refetch();
    } catch (problem) {
      setError(messageOf(problem));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`rounded-xl border border-gray-200 bg-white p-6 ${className}`}>
      <div className="mb-4 flex items-start gap-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orange-50">
          <KeyRound size={16} className="text-orange-600" />
        </div>
        <div>
          <h2 className="text-sm font-semibold text-gray-800">Password requests</h2>
          <p className="text-xs text-gray-500">People who forgot their password. Check it&apos;s really them before you reset it.</p>
        </div>
      </div>
      {made && <OneTimePassword {...made} onDone={() => setMade(null)} />}
      {(error || loadError) && <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error || "Couldn't load the requests."}</p>}
      {!loading && !loadError && data.length === 0 && <p className="text-sm text-gray-500">No requests.</p>}
      <ul className="divide-y divide-gray-100">
        {data.map((person) => (
          <li key={person.userId} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-gray-800">{person.name}</p>
              <p className="truncate text-xs text-gray-500">
                {person.login} · {person.role} · {new Date(person.requestedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
              </p>
            </div>
            <div className="flex gap-2">
              <button type="button" disabled={busy} onClick={() => act(person, "DELETE")} className="rounded-lg px-3 py-1.5 text-sm text-gray-500 hover:bg-gray-50 disabled:opacity-60">Dismiss</button>
              <button type="button" disabled={busy} onClick={() => act(person, "POST")} className="rounded-lg bg-orange-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-orange-700 disabled:opacity-60">Reset password</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
