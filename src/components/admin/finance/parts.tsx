"use client";

import { ReactNode, useEffect, useState } from "react";
import { Download, Loader2 } from "lucide-react";
import Modal from "@/components/ui/Modal";
import { useDepartments } from "@/hooks/useDepartments";
import { useFetch } from "@/hooks/useFetch";
import { classLabel, yearsOf } from "@/lib/academics";
import { messageOf } from "@/lib/sendJson";
import { cn } from "@/lib/utils";
import { TERMS } from "@/shared/institution";

// Small pieces shared by the Student Fees admin screens.

export const inputClass = "w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-500";
export const primaryButton = "inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-orange-600 hover:bg-orange-700 text-white disabled:opacity-50 transition-colors";
export const plainButton = "inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-medium border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 disabled:opacity-50 transition-colors";
export const headCell = "px-4 py-2 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide";

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-gray-600 mb-1">{label}</span>
      {children}
    </label>
  );
}

export function ErrorNote({ message }: { message: string }) {
  if (!message) return null;
  return <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{message}</p>;
}

export function LoadFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className="rounded-xl border border-red-100 bg-red-50 p-6 text-sm text-red-700 flex items-center justify-between gap-4">
      Could not load this. Check your connection and try again.
      <button onClick={onRetry} className={plainButton}>Try again</button>
    </div>
  );
}

export function Loading() {
  return <div role="status" className="py-16 flex justify-center text-gray-400"><Loader2 className="animate-spin" size={22} /><span className="sr-only">Loading</span></div>;
}

export function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4">
      <p className="text-xs text-gray-500">{label}</p>
      <p className="text-xl font-bold text-gray-900 mt-1 tabular-nums">{value}</p>
      {hint && <p className="text-xs text-gray-400 mt-0.5">{hint}</p>}
    </div>
  );
}

/** A dialog with a form in it: shows the error, blocks a second click, closes on Escape. */
export function FormDialog({ title, subtitle, submitLabel, danger, maxWidth, onClose, onSubmit, children }: {
  title: string;
  subtitle?: string;
  submitLabel: string;
  danger?: boolean;
  maxWidth?: string;
  onClose: () => void;
  /** Throw to show the message and keep the form open. */
  onSubmit: () => Promise<void>;
  children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  return (
    <Modal title={title} subtitle={subtitle} onClose={() => !busy && onClose()} maxWidth={maxWidth} panelClassName="max-h-[90vh] flex flex-col" portal>
      <form
        className="px-6 py-5 space-y-4 overflow-y-auto"
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          setBusy(true);
          setError("");
          try {
            await onSubmit();
          } catch (failure) {
            setError(messageOf(failure));
            setBusy(false);
          }
        }}
      >
        {children}
        <ErrorNote message={error} />
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={busy} className={plainButton}>Cancel</button>
          <button type="submit" disabled={busy} className={cn(primaryButton, danger && "!bg-red-600 hover:!bg-red-700")}>
            {busy && <Loader2 size={14} className="animate-spin" />}
            {submitLabel}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export interface ClassChoice {
  branch: string;
  year: string;
  section: string;
}
export const ANY_CLASS: ClassChoice = { branch: "", year: "", section: "" };

/** Branch, year and section pickers filled from the real departments and sections. */
export function ClassPicker({ value, onChange }: { value: ClassChoice; onChange: (value: ClassChoice) => void }) {
  const { branches } = useDepartments();
  const { data: sections } = useFetch<{ section: string }[] | string[]>(
    value.branch && value.year ? `/api/admin/sections?branch=${encodeURIComponent(value.branch)}&year=${value.year}` : null,
    []
  );
  const names = value.branch && value.year ? sections.map((row) => (typeof row === "string" ? row : row.section)) : [];
  return (
    <>
      <select aria-label={TERMS.branch} value={value.branch} onChange={(event) => onChange({ ...ANY_CLASS, branch: event.target.value })} className={cn(inputClass, "!w-auto")}>
        <option value="">All {TERMS.branches.toLowerCase()}</option>
        {branches.map((branch) => <option key={branch}>{branch}</option>)}
      </select>
      <select aria-label={TERMS.year} value={value.year} disabled={!value.branch} onChange={(event) => onChange({ ...value, year: event.target.value, section: "" })} className={cn(inputClass, "!w-auto disabled:bg-gray-50 disabled:text-gray-400")}>
        <option value="">All {TERMS.years.toLowerCase()}</option>
        {value.branch && yearsOf(value.branch).map((year) => <option key={year} value={year}>{classLabel(year)}</option>)}
      </select>
      <select aria-label="Section" value={value.section} disabled={!value.year} onChange={(event) => onChange({ ...value, section: event.target.value })} className={cn(inputClass, "!w-auto disabled:bg-gray-50 disabled:text-gray-400")}>
        <option value="">All sections</option>
        {names.map((name) => <option key={name}>{name}</option>)}
      </select>
    </>
  );
}

/** Drops the empty filters. */
export const filled = (filters: Record<string, string>) => Object.fromEntries(Object.entries(filters).filter(([, value]) => value));

export function DownloadButton({ url, filters, fileName, onError }: { url: string; filters: Record<string, string>; fileName: string; onError: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  async function download() {
    setBusy(true);
    onError("");
    try {
      const response = await fetch(url, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(filters) });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? "Could not download the report");
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await response.blob());
      link.download = fileName;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch (failure) {
      onError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <button onClick={download} disabled={busy} className={plainButton}>
      {busy ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} Download CSV
    </button>
  );
}

export function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (page: number) => void }) {
  if (pages <= 1) return null;
  return (
    <nav aria-label="Pages" className="flex items-center justify-end gap-3 text-sm text-gray-500">
      <button onClick={() => onPage(page - 1)} disabled={page <= 1} className={plainButton}>Previous</button>
      Page {page} of {pages}
      <button onClick={() => onPage(page + 1)} disabled={page >= pages} className={plainButton}>Next</button>
    </nav>
  );
}
