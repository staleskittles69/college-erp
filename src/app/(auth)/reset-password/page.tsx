"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AuthCard, authButtonClass, authInputClass } from "@/components/shared/AuthCard";
import { PASSWORD_RULES_HINT, validatePasswordStrength } from "@/lib/passwordRules";
import { messageOf, sendJson } from "@/lib/sendJson";

// Opened from the emailed link. The secret is after the "#" (see server/auth/passwordReset.ts).
export default function ResetPasswordPage() {
  const [token, setToken] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => setToken(window.location.hash.slice(1)), []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const problem = password !== confirm ? "The new passwords don't match." : validatePasswordStrength(password);
    setError(problem ?? "");
    if (problem) return;
    setBusy(true);
    try {
      await sendJson("/api/auth/reset-password", "POST", { token, newPassword: password });
      setDone(true);
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard title="Choose a new password" subtitle="You'll be signed out on all your devices.">
      {done ? (
        <p role="status" className="text-sm text-gray-700">Your password is changed. You can log in with it now.</p>
      ) : token === "" ? (
        <p role="alert" className="text-sm text-gray-700">This link isn&apos;t complete. Open it again from the email, or ask for a new one.</p>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-gray-700">New password</label>
            <input id="password" type="password" required autoComplete="new-password" maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} className={authInputClass} />
            <p className="mt-1.5 text-xs text-gray-400">{PASSWORD_RULES_HINT}</p>
          </div>
          <div>
            <label htmlFor="confirm" className="mb-1.5 block text-sm font-medium text-gray-700">Confirm new password</label>
            <input id="confirm" type="password" required autoComplete="new-password" maxLength={128} value={confirm} onChange={(e) => setConfirm(e.target.value)} className={authInputClass} />
          </div>
          {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">{error}</p>}
          <button type="submit" disabled={busy || !token} className={authButtonClass}>{busy ? "Saving…" : "Save new password"}</button>
        </form>
      )}
      <div className="mt-6 flex justify-center gap-6 text-sm text-gray-500">
        <Link href="/login" className="hover:text-orange-600">Log in</Link>
        {!done && <Link href="/forgot-password" className="hover:text-orange-600">Ask for a new link</Link>}
      </div>
    </AuthCard>
  );
}
