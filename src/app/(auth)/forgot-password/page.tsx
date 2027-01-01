"use client";

import { useState } from "react";
import Link from "next/link";
import { AuthCard, authButtonClass, authInputClass } from "@/components/shared/AuthCard";
import { messageOf, sendJson } from "@/lib/sendJson";

export default function ForgotPasswordPage() {
  const [identifier, setIdentifier] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await sendJson("/api/auth/forgot-password", "POST", { identifier });
      setSent(true);
    } catch (problem) {
      setError(messageOf(problem));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard title="Forgot your password?" subtitle="Tell us who you are and we'll help you back in.">
      {sent ? (
        <div role="status" className="space-y-3 text-sm text-gray-700">
          <p>If we know that account, your request is on its way.</p>
          <p><strong>Teachers, parents and office staff:</strong> look for an email with a link that works for one hour. If nothing comes, the office has your request.</p>
          <p><strong>Students:</strong> the office will give you a new password. Please ask them in person.</p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="identifier" className="mb-1.5 block text-sm font-medium text-gray-700">Roll number or email</label>
            <input id="identifier" required autoFocus maxLength={254} autoComplete="username" value={identifier} onChange={(e) => setIdentifier(e.target.value)} className={authInputClass} />
          </div>
          {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">{error}</p>}
          <button type="submit" disabled={busy} className={authButtonClass}>{busy ? "Sending…" : "Get help"}</button>
        </form>
      )}
      <Link href="/login" className="mt-6 block text-center text-sm text-gray-500 hover:text-orange-600">Back to log in</Link>
    </AuthCard>
  );
}
