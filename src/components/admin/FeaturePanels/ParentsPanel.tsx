"use client";

import { FormEvent, useState } from "react";
import { Users } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { useFetch } from "@/hooks/useFetch";

interface ParentLogin { id: string; name: string; email: string; phone: string }
interface NewLogin { name: string; email: string; password: string }

const INPUT = "w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-orange-500";
const LABEL = "block text-xs font-medium text-gray-600 mb-1";
const BLANK = { name: "", email: "", phone: "" };

/** Parent logins linked to one student: add, link an existing one, reset a password or unlink. */
export function ParentsPanel({ studentId, studentName }: { studentId: string; studentName: string }) {
  const { data: parents, loading, error: loadError, refetch } = useFetch<ParentLogin[]>(`/api/admin/parents?studentId=${studentId}`, []);
  const [form, setForm] = useState(BLANK);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [linkQuestion, setLinkQuestion] = useState("");
  const [confirmUnlink, setConfirmUnlink] = useState<string | null>(null);
  const [newLogin, setNewLogin] = useState<NewLogin | null>(null);

  async function send(url: string, method: string, body: object) {
    setBusy(true);
    setError("");
    setLinkQuestion("");
    try {
      const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json();
      if (response.ok) return result;
      if (response.status === 409) setLinkQuestion(result.error);
      else setError(result.error ?? "Something went wrong. Please try again.");
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
    return null;
  }

  async function add(linkExisting: boolean) {
    const result = await send("/api/admin/parents", "POST", { studentId, ...form, linkExisting });
    if (!result) return;
    setNewLogin(result.plainPassword ? { name: result.name, email: result.email, password: result.plainPassword } : null);
    setForm(BLANK);
    refetch();
  }

  async function resetPassword(parent: ParentLogin) {
    const result = await send("/api/admin/parents/reset-password", "POST", { studentId, parentId: parent.id });
    if (result) setNewLogin({ name: parent.name, email: parent.email, password: result.plainPassword });
  }

  async function unlink(parent: ParentLogin) {
    const result = await send("/api/admin/parents", "DELETE", { studentId, parentId: parent.id });
    setConfirmUnlink(null);
    if (!result) return;
    setNewLogin(null);
    refetch();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    add(false);
  }

  function change(field: keyof typeof BLANK, value: string) {
    setForm({ ...form, [field]: value });
    setLinkQuestion("");
  }

  return (
    <div className="space-y-5">
      {newLogin && (
        <div role="status" className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-900">
          <p className="font-medium">Login for {newLogin.name}</p>
          <p className="mt-1">Email: {newLogin.email}</p>
          <p>Password: <span className="font-mono">{newLogin.password}</span></p>
          <p className="mt-1 text-green-800">Write this down now. It won&apos;t be shown again. They&apos;ll choose their own password when they first log in.</p>
        </div>
      )}
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{error}</p>}

      <div className="rounded-xl border border-gray-200 bg-white p-5">
        <h3 className="mb-3 text-sm font-semibold text-gray-800">Parent logins</h3>
        {loading ? (
          <div className="h-12 rounded bg-gray-100 animate-pulse" />
        ) : loadError ? (
          <p className="text-sm text-gray-500">Couldn&apos;t load the parents. Refresh the page to try again.</p>
        ) : parents.length === 0 ? (
          <EmptyState icon={<Users size={30} />} title="No parent login yet" subtitle={`Add one below so a parent can see ${studentName}'s records.`} />
        ) : (
          <ul className="divide-y divide-gray-100">
            {parents.map((parent) => (
              <li key={parent.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 text-sm">
                  <p className="font-medium text-gray-900">{parent.name}</p>
                  <p className="break-all text-gray-500">{parent.email}{parent.phone ? ` · ${parent.phone}` : ""}</p>
                </div>
                {confirmUnlink === parent.id ? (
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="text-gray-600">Remove access to {studentName}&apos;s records? A login with no other child is deleted.</span>
                    <button type="button" disabled={busy} onClick={() => unlink(parent)} className="rounded-lg bg-red-600 px-3 py-1.5 font-medium text-white hover:bg-red-700 disabled:opacity-60">Unlink</button>
                    <button type="button" onClick={() => setConfirmUnlink(null)} className="rounded-lg border border-gray-200 px-3 py-1.5 text-gray-700 hover:bg-gray-50">Cancel</button>
                  </div>
                ) : (
                  <div className="flex gap-2 text-sm">
                    <button type="button" disabled={busy} onClick={() => resetPassword(parent)} className="rounded-lg border border-gray-200 px-3 py-1.5 text-gray-700 hover:bg-gray-50 disabled:opacity-60">Reset password</button>
                    <button type="button" disabled={busy} onClick={() => setConfirmUnlink(parent.id)} className="rounded-lg border border-red-200 px-3 py-1.5 text-red-700 hover:bg-red-50 disabled:opacity-60">Unlink</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <form onSubmit={submit} className="rounded-xl border border-gray-200 bg-white p-5">
        <h3 className="mb-3 text-sm font-semibold text-gray-800">Add a parent</h3>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="parent-name" className={LABEL}>Name</label>
            <input id="parent-name" required maxLength={100} value={form.name} onChange={(e) => change("name", e.target.value)} className={INPUT} />
          </div>
          <div>
            <label htmlFor="parent-email" className={LABEL}>Email (used to log in)</label>
            <input id="parent-email" type="email" required maxLength={200} value={form.email} onChange={(e) => change("email", e.target.value)} className={INPUT} />
          </div>
          <div>
            <label htmlFor="parent-phone" className={LABEL}>Phone (optional)</label>
            <input id="parent-phone" type="tel" maxLength={20} value={form.phone} onChange={(e) => change("phone", e.target.value)} className={INPUT} />
          </div>
        </div>
        {linkQuestion && (
          <div role="alert" className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <p>{linkQuestion}</p>
            <button type="button" disabled={busy} onClick={() => add(true)} className="mt-2 rounded-lg border border-amber-300 bg-white px-3 py-1.5 font-medium hover:bg-amber-100 disabled:opacity-60">Same person, link them</button>
          </div>
        )}
        <button type="submit" disabled={busy} className="mt-4 bg-orange-600 hover:bg-orange-700 text-white text-sm font-medium px-6 py-2 rounded-lg transition-colors disabled:opacity-60">
          {busy ? "Saving..." : "Add parent"}
        </button>
      </form>
    </div>
  );
}
