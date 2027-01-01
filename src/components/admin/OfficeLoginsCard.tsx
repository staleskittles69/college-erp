"use client";

import { useState } from "react";
import { Users } from "lucide-react";
import { OneTimePassword } from "@/components/admin/OneTimePassword";
import { Field, FormDialog, inputClass } from "@/components/admin/finance/parts";
import { useFetch } from "@/hooks/useFetch";
import { messageOf, sendJson } from "@/lib/sendJson";

interface OfficeLogin {
  id: string;
  name: string;
  email: string;
  role: "admin" | "accountant";
  isYou: boolean;
}

const NONE: OfficeLogin[] = [];
const ROLE_LABEL = { admin: "Admin", accountant: "Accountant" };
const linkButton = "rounded-lg px-2 py-1 text-sm hover:bg-gray-50 disabled:opacity-60";

// Settings card: who can log in as an admin or an accountant.
export default function OfficeLoginsCard({ className = "" }: { className?: string }) {
  const { data, loading, error: loadError, refetch } = useFetch<OfficeLogin[]>("/api/admin/office-logins", NONE);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", role: "accountant" });
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [made, setMade] = useState<{ name: string; password: string } | null>(null);

  async function add() {
    const { plainPassword } = await sendJson<{ plainPassword: string }>("/api/admin/office-logins", "POST", form);
    setMade({ name: form.name, password: plainPassword });
    setForm({ name: "", email: "", role: "accountant" });
    setAdding(false);
    refetch();
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (problem) {
      setError(messageOf(problem));
    } finally {
      setBusy(false);
      setConfirmingId(null);
    }
  }

  const reset = (login: OfficeLogin) =>
    run(async () => {
      const { plainPassword } = await sendJson<{ plainPassword: string }>(`/api/admin/password-requests/${login.id}`, "POST");
      setMade({ name: login.name, password: plainPassword });
    });

  const remove = (login: OfficeLogin) =>
    run(async () => {
      await sendJson(`/api/admin/office-logins/${login.id}`, "DELETE");
      refetch();
    });

  return (
    <section className={`rounded-xl border border-gray-200 bg-white p-6 ${className}`}>
      <div className="mb-4 flex items-start gap-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orange-50">
          <Users size={16} className="text-orange-600" />
        </div>
        <div className="flex-1">
          <h2 className="text-sm font-semibold text-gray-800">Office logins</h2>
          <p className="text-xs text-gray-500">Admins can do everything. Accountants only see the fees pages.</p>
        </div>
        <button type="button" onClick={() => setAdding(true)} className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50">Add login</button>
      </div>
      {made && <OneTimePassword {...made} onDone={() => setMade(null)} />}
      {(error || loadError) && <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error || "Couldn't load the logins."}</p>}
      {loading && <p className="text-sm text-gray-500">Loading…</p>}
      <ul className="divide-y divide-gray-100">
        {data.map((login) => (
          <li key={login.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-gray-800">{login.name}{login.isYou && " (you)"}</p>
              <p className="truncate text-xs text-gray-500">{login.email} · {ROLE_LABEL[login.role]}</p>
            </div>
            {!login.isYou && (confirmingId === login.id ? (
              <div className="flex items-center gap-1 text-sm text-gray-600">
                Remove this login?
                <button type="button" disabled={busy} onClick={() => remove(login)} className={`${linkButton} font-medium text-red-600`}>Remove</button>
                <button type="button" disabled={busy} onClick={() => setConfirmingId(null)} className={linkButton}>Keep</button>
              </div>
            ) : (
              <div className="flex gap-1">
                <button type="button" disabled={busy} onClick={() => reset(login)} className={`${linkButton} text-gray-600`}>Reset password</button>
                <button type="button" disabled={busy} onClick={() => setConfirmingId(login.id)} className={`${linkButton} text-red-600`}>Remove</button>
              </div>
            ))}
          </li>
        ))}
      </ul>
      {adding && (
        <FormDialog title="Add office login" subtitle="You'll get a one-time password to pass on." submitLabel="Add login" onClose={() => setAdding(false)} onSubmit={add}>
          <Field label="Name"><input required maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputClass} /></Field>
          <Field label="Email"><input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputClass} /></Field>
          <Field label="Role">
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className={inputClass}>
              <option value="accountant">Accountant (fees pages only)</option>
              <option value="admin">Admin (everything)</option>
            </select>
          </Field>
        </FormDialog>
      )}
    </section>
  );
}
