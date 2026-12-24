"use client";

import { useEffect, useState } from "react";
import Modal from "@/components/ui/Modal";
import { classLabel } from "@/lib/academics";
import { ADMISSION_DOCUMENTS, OPEN_STATUSES, STATUS_LABELS, type Applicant } from "@/lib/admissions";
import { messageOf, sendJson } from "@/lib/sendJson";
import { yearName } from "@/lib/terms";
import { ApplicantForm, inputClass, labelClass } from "./ApplicantForm";

interface Admitted { userId: string; rollNo: string; email: string; section: string; plainPassword: string }

const plainButton = "rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-600 hover:bg-gray-50 disabled:opacity-50";
const primaryButton = "rounded-lg bg-orange-600 px-4 py-2 text-sm font-medium text-white hover:bg-orange-700 disabled:opacity-50";

/** One applicant: status, documents, notes, and admitting them. */
export function ApplicantDrawer({ applicant, onChange, onClose }: { applicant: Applicant; onChange: () => Promise<void>; onClose: () => void }) {
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState("");
  const [section, setSection] = useState("Section 1");
  const [sections, setSections] = useState<string[]>([]);
  const [confirming, setConfirming] = useState<"admit" | "delete" | null>(null);
  const [admitted, setAdmitted] = useState<Admitted | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const url = `/api/admin/admissions/${applicant.id}`;
  const locked = applicant.status === "admitted";
  const { branch, year } = applicant;

  useEffect(() => {
    sendJson<string[]>(`/api/admin/sections?branch=${encodeURIComponent(branch)}&year=${year}`).then(setSections).catch(() => setSections([]));
  }, [branch, year]);

  async function run<T>(action: () => Promise<T>): Promise<T | null> {
    setBusy(true);
    setError("");
    try {
      const result = await action();
      await onChange();
      return result;
    } catch (reason) {
      setError(messageOf(reason));
      return null;
    } finally {
      setBusy(false);
      setConfirming(null);
    }
  }
  const patch = (changes: object) => run(() => sendJson(url, "PATCH", changes));

  const facts = [
    ["Class", `${classLabel(year)}, ${yearName(applicant.academicYear)}`],
    ["Date of birth", applicant.dob],
    ["Gender", applicant.gender],
    [applicant.relation, applicant.parentName],
    ["Phone", applicant.parentPhone],
    ["Email", applicant.parentEmail],
    ["Previous school", applicant.previousSchool],
    ["Address", applicant.address],
  ].filter(([, value]) => value);

  return (
    <Modal title={applicant.name} subtitle={STATUS_LABELS[applicant.status]} onClose={onClose} maxWidth="max-w-2xl" panelClassName="flex max-h-[90vh] flex-col">
      <div className="space-y-6 overflow-y-auto p-6 text-sm">
        {error && <p role="alert" className="text-red-600">{error}</p>}
        {admitted && (
          <div role="status" className="space-y-1 rounded-xl border border-green-200 bg-green-50 p-4 text-green-900">
            <p className="font-medium">{applicant.name} is now a student in {classLabel(year)}, {admitted.section}.</p>
            <p>Roll number: {admitted.rollNo}</p>
            <p>Login: {admitted.email}</p>
            <p>Password: <span className="font-mono">{admitted.plainPassword}</span></p>
            <p className="text-xs">Write the password down now. It won&apos;t be shown again. To add a parent login, open the student&apos;s page and choose Parents.</p>
          </div>
        )}
        {locked && !admitted && <p className="text-gray-600">Admitted{applicant.student?.section && ` to ${applicant.student.section}`}. Changes are now made on the student&apos;s own page.</p>}

        {editing ? (
          <ApplicantForm applicant={applicant} busy={busy} onCancel={() => setEditing(false)} onSave={async (details) => { if (await patch({ details })) setEditing(false); }} />
        ) : (
          <>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
              {facts.map(([label, value]) => (
                <div key={label} className="flex gap-2">
                  <dt className="w-28 shrink-0 text-gray-500">{label}</dt>
                  <dd className="min-w-0 break-words font-medium text-gray-800">{value}</dd>
                </div>
              ))}
            </dl>

            <fieldset disabled={locked || busy}>
              <legend className={labelClass}>Documents received</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {ADMISSION_DOCUMENTS.map((name) => (
                  <label key={name} className="flex items-center gap-2 text-gray-700">
                    <input
                      type="checkbox"
                      checked={applicant.documents.includes(name)}
                      onChange={(event) => patch({ documents: event.target.checked ? [...applicant.documents, name] : applicant.documents.filter((item) => item !== name) })}
                      className="accent-orange-600"
                    />
                    {name}
                  </label>
                ))}
              </div>
            </fieldset>

            <div>
              <p className={labelClass}>Notes</p>
              {applicant.notes.length === 0 && <p className="text-gray-500">No notes yet.</p>}
              <ul className="space-y-2">
                {applicant.notes.map((item) => (
                  <li key={item.at + item.text} className="rounded-lg bg-gray-50 px-3 py-2 text-gray-700">
                    <span className="whitespace-pre-line break-words">{item.text}</span>
                    <span className="block text-xs text-gray-500">{item.by}, {new Date(item.at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</span>
                  </li>
                ))}
              </ul>
              {!locked && (
                <div className="mt-2 flex gap-2">
                  <input aria-label="New note" value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} placeholder="Called the family, visit booked…" className={inputClass} />
                  <button type="button" disabled={busy || !note.trim()} onClick={async () => { if (await patch({ note })) setNote(""); }} className={`${plainButton} shrink-0`}>Add note</button>
                </div>
              )}
            </div>

            {!locked && (
              <div className="space-y-4 border-t border-gray-100 pt-4">
                <div>
                  <label htmlFor="a-status" className={labelClass}>Status</label>
                  <select id="a-status" value={applicant.status} disabled={busy} onChange={(event) => patch({ status: event.target.value })} className={inputClass}>
                    {[...OPEN_STATUSES, "declined" as const].map((status) => <option key={status} value={status}>{STATUS_LABELS[status]}</option>)}
                  </select>
                </div>
                {applicant.status === "offered" ? (
                  <div className="flex flex-wrap items-end gap-3">
                    <div>
                      <label htmlFor="a-section" className={labelClass}>Section</label>
                      <input id="a-section" list="a-sections" value={section} maxLength={30} onChange={(event) => setSection(event.target.value)} className={inputClass} />
                      <datalist id="a-sections">{sections.map((option) => <option key={option} value={option} />)}</datalist>
                    </div>
                    {confirming === "admit" ? (
                      <>
                        <button type="button" disabled={busy} onClick={async () => setAdmitted(await run(() => sendJson<Admitted>(`${url}/admit`, "POST", { section })))} className={primaryButton}>Yes, create the student</button>
                        <button type="button" onClick={() => setConfirming(null)} className={plainButton}>Cancel</button>
                      </>
                    ) : (
                      <button type="button" disabled={busy || !section.trim()} onClick={() => setConfirming("admit")} className={primaryButton}>Admit</button>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-gray-500">Set the status to Offered to admit this child.</p>
                )}
                <div className="flex flex-wrap gap-3">
                  <button type="button" onClick={() => setEditing(true)} className={plainButton}>Edit details</button>
                  {confirming === "delete" ? (
                    <>
                      <button type="button" disabled={busy} onClick={async () => { if (await run(() => sendJson(url, "DELETE"))) onClose(); }} className="rounded-lg bg-red-600 px-3 py-2 text-sm text-white hover:bg-red-700 disabled:opacity-50">Yes, delete this record</button>
                      <button type="button" onClick={() => setConfirming(null)} className={plainButton}>Cancel</button>
                    </>
                  ) : (
                    <button type="button" onClick={() => setConfirming("delete")} className={`${plainButton} text-red-600`}>Delete</button>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
