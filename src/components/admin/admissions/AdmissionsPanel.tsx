"use client";

import { useState } from "react";
import Modal from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { useFetch } from "@/hooks/useFetch";
import { classLabel } from "@/lib/academics";
import { STATUS_LABELS, type Applicant, type ApplicantDetails, type ApplicantStatus } from "@/lib/admissions";
import { messageOf, sendJson } from "@/lib/sendJson";
import { yearName } from "@/lib/terms";
import { ApplicantDrawer } from "./ApplicantDrawer";
import { ApplicantForm } from "./ApplicantForm";

const STATUSES = Object.keys(STATUS_LABELS) as ApplicantStatus[];

export function AdmissionsPanel() {
  const { data: applicants, loading, error, setData } = useFetch<Applicant[]>("/api/admin/admissions", []);
  const [status, setStatus] = useState<ApplicantStatus | "all">("all");
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState("");
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");

  // Reloads quietly, so an open applicant stays on screen.
  const reload = async () => setData(await sendJson<Applicant[]>("/api/admin/admissions"));
  const text = search.trim().toLowerCase();
  const shown = applicants.filter(
    (item) => (status === "all" || item.status === status) && (!text || [item.name, item.parentName, item.parentPhone].some((value) => value.toLowerCase().includes(text))),
  );
  const open = applicants.find((item) => item.id === openId);

  async function add(details: ApplicantDetails) {
    setBusy(true);
    setFormError("");
    try {
      const created = await sendJson<Applicant>("/api/admin/admissions", "POST", details);
      await reload();
      setAdding(false);
      setOpenId(created.id);
    } catch (reason) {
      setFormError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader title="Admissions" subtitle="Follow each family from first enquiry to admission." />
      <div className="flex flex-wrap items-center gap-3">
        <input aria-label="Search applicants" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by child, parent or phone" className="min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500" />
        <button type="button" onClick={() => { setFormError(""); setAdding(true); }} data-tour="add-enquiry" className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-medium text-white hover:bg-orange-700">New enquiry</button>
      </div>
      <div className="flex flex-wrap gap-2" data-tour="admission-status">
        {(["all", ...STATUSES] as const).map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={status === option}
            onClick={() => setStatus(option)}
            className={`rounded-lg border px-3 py-1.5 text-sm ${status === option ? "border-orange-600 bg-orange-50 text-orange-800" : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50"}`}
          >
            {option === "all" ? "All" : STATUS_LABELS[option]} ({option === "all" ? applicants.length : applicants.filter((item) => item.status === option).length})
          </button>
        ))}
      </div>

      {loading ? (
        <div className="h-48 animate-pulse rounded-xl border border-gray-200 bg-white" />
      ) : error ? (
        <p role="alert" className="text-sm text-red-600">Admissions couldn&apos;t be loaded. Please refresh the page.</p>
      ) : shown.length === 0 ? (
        <p className="text-sm text-gray-500">{applicants.length === 0 ? "No enquiries yet. Add the first one with New enquiry." : "Nobody matches."}</p>
      ) : (
        <ul className="divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200 bg-white">
          {shown.map((item) => (
            <li key={item.id}>
              <button type="button" onClick={() => setOpenId(item.id)} className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3 text-left text-sm hover:bg-gray-50">
                <span>
                  <span className="block font-medium text-gray-900">{item.name}</span>
                  <span className="block text-xs text-gray-500">{classLabel(item.year)}, {yearName(item.academicYear)} · {item.parentName}, {item.parentPhone}</span>
                </span>
                <span className="rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-700">{STATUS_LABELS[item.status]}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {adding && (
        <Modal title="New enquiry" onClose={() => setAdding(false)} maxWidth="max-w-2xl" panelClassName="flex max-h-[90vh] flex-col">
          <div className="space-y-4 overflow-y-auto p-6">
            {formError && <p role="alert" className="text-sm text-red-600">{formError}</p>}
            <ApplicantForm busy={busy} onSave={add} onCancel={() => setAdding(false)} />
          </div>
        </Modal>
      )}
      {open && <ApplicantDrawer key={open.id} applicant={open} onChange={reload} onClose={() => setOpenId("")} />}
    </div>
  );
}
