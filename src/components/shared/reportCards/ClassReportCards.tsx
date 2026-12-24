"use client";

import { useCallback, useEffect, useState } from "react";
import { Printer } from "lucide-react";
import type { ReportCardContent } from "@/models/ReportCard";
import { PageHeader } from "@/components/ui/PageHeader";
import { useDepartments } from "@/hooks/useDepartments";
import { classLabel, yearsOf } from "@/lib/academics";
import { missingMarks } from "@/lib/missingMarks";
import { messageOf, sendJson } from "@/lib/sendJson";
import { currentTerm, fullClassName, yearName } from "@/lib/terms";
import { TERMS } from "@/shared/institution";
import { ReportCard } from "./ReportCard";

interface ClassKey { branch: string; year: number; section: string }
interface Row { studentId: string; name: string; rollNo: string; status: "draft" | "published"; remarks: string; card: ReportCardContent | null }

const selectClass = "w-full text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-orange-500 disabled:opacity-50";
const labelClass = "block text-xs font-medium text-gray-600 mb-1";
const primaryButton = "rounded-lg bg-orange-600 px-4 py-2 text-sm font-medium text-white hover:bg-orange-700 disabled:opacity-50";
const plainButton = "rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm text-gray-600 hover:bg-gray-50 disabled:opacity-50";

/** A class's report cards for one term. Class teachers add remarks; admins also publish. */
export function ClassReportCards({ role }: { role: "admin" | "teacher" }) {
  const now = currentTerm();
  const [cls, setCls] = useState<ClassKey | null>(null);
  const [period, setPeriod] = useState(`${now.academicYear}-${now.term}`);
  const [academicYear, term] = period.split("-").map(Number);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [openId, setOpenId] = useState("");
  const [remarks, setRemarks] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    if (!cls) return null;
    const query = new URLSearchParams({ branch: cls.branch, year: String(cls.year), section: cls.section, academicYear: String(academicYear), term: String(term) });
    return sendJson<Row[]>(`/api/report-cards?${query}`);
  }, [cls, academicYear, term]);

  useEffect(() => {
    let current = true;
    setRows(null);
    setOpenId("");
    setConfirming(false);
    setError("");
    setMessage("");
    load().then((data) => current && setRows(data)).catch((reason) => current && setError(messageOf(reason)));
    return () => { current = false; };
  }, [load]);

  async function run(action: () => Promise<string>) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const done = await action();
      setRows(await load());
      setMessage(done);
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  const open = rows?.find((row) => row.studentId === openId);
  const ready = rows?.filter((row) => row.status === "draft" && row.card) ?? [];
  const gaps = missingMarks(rows ?? []);
  const incomplete = ready.filter((row) => gaps.has(row.studentId)).length;
  const publish = () =>
    run(async () => {
      const done = await sendJson<{ published: number; withoutMarks: string[] }>("/api/report-cards/publish", "POST", { ...cls, academicYear, term });
      const skipped = done.withoutMarks.length > 0 ? ` Not published because they have no marks: ${done.withoutMarks.join(", ")}.` : "";
      return `Published ${done.published} report card${done.published === 1 ? "" : "s"}.${skipped}`;
    });
  const saveRemarks = (row: Row) =>
    run(async () => {
      await sendJson("/api/report-cards", "PUT", { ...cls, academicYear, term, studentId: row.studentId, remarks });
      return `Remarks saved for ${row.name}.`;
    });
  const unpublish = (row: Row) =>
    run(async () => {
      await sendJson("/api/report-cards/unpublish", "POST", { studentId: row.studentId, academicYear, term });
      return `${row.name}'s report card is a draft again. They and their parents can't see it until you publish it.`;
    });

  return (
    <div className="space-y-5">
      <div className="space-y-5 print:hidden">
        <PageHeader title="Report Cards" subtitle={role === "admin" ? "Check a class's report cards, then publish them to students and parents." : "Check your class's report cards and add remarks. An admin publishes them."} />
        <div className="grid grid-cols-1 gap-4 rounded-xl border border-gray-200 bg-white p-5 sm:grid-cols-2 lg:grid-cols-4" data-tour="class-picker">
          {role === "admin" ? <AdminClassPicker onChange={setCls} /> : <TeacherClassPicker onChange={setCls} />}
          <div>
            <label htmlFor="rc-term" className={labelClass}>Term</label>
            <select id="rc-term" value={period} onChange={(event) => setPeriod(event.target.value)} className={selectClass}>
              {[now.academicYear, now.academicYear - 1].flatMap((year) => [2, 1].map((n) => <option key={`${year}-${n}`} value={`${year}-${n}`}>Term {n}, {yearName(year)}</option>))}
            </select>
          </div>
        </div>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        {message && <p role="status" className="text-sm text-green-700">{message}</p>}

        {cls && !rows && !error && <p className="text-sm text-gray-500">Loading...</p>}
        {rows?.length === 0 && <p className="text-sm text-gray-500">No students in this class.</p>}
        {rows && rows.length > 0 && (
          <section className="overflow-hidden rounded-xl border border-gray-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-5 py-4">
              <p className="text-sm text-gray-600">{rows.filter((row) => row.status === "published").length} of {rows.length} published</p>
              {role === "admin" && ready.length > 0 && (confirming ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm text-gray-700">Publish {ready.length}? Students and parents are notified.{incomplete > 0 && <strong className="font-medium text-red-700"> {incomplete} {incomplete === 1 ? "has" : "have"} marks missing.</strong>}</span>
                  <button onClick={publish} disabled={busy} className={primaryButton}>{busy ? "Publishing..." : "Yes, publish"}</button>
                  <button onClick={() => setConfirming(false)} disabled={busy} className={plainButton}>Cancel</button>
                </div>
              ) : (
                <button onClick={() => setConfirming(true)} disabled={busy} className={primaryButton}>Publish class</button>
              ))}
            </div>
            <ul className="divide-y divide-gray-100">
              {rows.map((row) => (
                <li key={row.studentId}>
                  <button
                    onClick={() => { setOpenId(row.studentId === openId ? "" : row.studentId); setRemarks(row.remarks); }}
                    aria-expanded={row.studentId === openId}
                    className={`flex w-full flex-wrap items-center justify-between gap-2 px-5 py-3 text-left text-sm hover:bg-gray-50 ${row.studentId === openId ? "bg-orange-50" : ""}`}
                  >
                    <span><span className="font-medium text-gray-800">{row.name}</span> <span className="text-xs text-gray-500">{row.rollNo}</span></span>
                    <span className="flex flex-wrap items-center gap-3 text-xs">
                      {row.status === "draft" && gaps.has(row.studentId) && <span className="text-red-700">Missing: {gaps.get(row.studentId)!.join(", ")}</span>}
                      <span className="text-gray-600">{row.card ? `${row.card.pct}%, ${row.card.grade}` : "No marks yet"}</span>
                      <span className={`rounded px-2 py-0.5 font-medium ${row.status === "published" ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-600"}`}>{row.status === "published" ? "Published" : "Draft"}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {open && (
          <div className="flex flex-wrap items-end gap-3">
            {open.status === "draft" ? (
              <>
                <div className="min-w-0 flex-1 basis-72">
                  <label htmlFor="rc-remarks" className={labelClass}>Remarks for {open.name}</label>
                  <textarea id="rc-remarks" value={remarks} maxLength={500} rows={2} onChange={(event) => setRemarks(event.target.value)} className={selectClass} />
                </div>
                <button onClick={() => saveRemarks(open)} disabled={busy} className={primaryButton}>Save remarks</button>
              </>
            ) : role === "admin" ? (
              <button onClick={() => unpublish(open)} disabled={busy} className={plainButton}>Unpublish to make changes</button>
            ) : (
              <p className="text-sm text-gray-500">Published. Ask an admin to unpublish it if something needs changing.</p>
            )}
            {open.card && <button onClick={() => window.print()} className={`${plainButton} flex items-center gap-2`}><Printer size={16} /> Print</button>}
          </div>
        )}
      </div>
      {open?.card && <ReportCard card={open.card} academicYear={academicYear} term={term} preview={open.status === "draft"} />}
    </div>
  );
}

function AdminClassPicker({ onChange }: { onChange: (cls: ClassKey | null) => void }) {
  const { departments } = useDepartments();
  const [branch, setBranch] = useState("");
  const [year, setYear] = useState<number | "">("");
  const [section, setSection] = useState("");
  const [sections, setSections] = useState<string[]>([]);

  useEffect(() => {
    setSections([]);
    if (!branch || !year) return;
    let current = true;
    sendJson<string[]>(`/api/admin/sections?branch=${encodeURIComponent(branch)}&year=${year}`).then((data) => current && setSections(data)).catch(() => {});
    return () => { current = false; };
  }, [branch, year]);

  function pick(next: { branch: string; year: number | ""; section: string }) {
    setBranch(next.branch);
    setYear(next.year);
    setSection(next.section);
    onChange(next.branch && next.year && next.section ? { branch: next.branch, year: next.year, section: next.section } : null);
  }

  return (
    <>
      <div>
        <label htmlFor="rc-branch" className={labelClass}>{TERMS.branch}</label>
        <select id="rc-branch" value={branch} onChange={(event) => pick({ branch: event.target.value, year: "", section: "" })} className={selectClass}>
          <option value="">Select</option>
          {departments.map((department) => <option key={department.slug} value={department.name}>{department.label}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="rc-year" className={labelClass}>{TERMS.year}</label>
        <select id="rc-year" value={year} disabled={!branch} onChange={(event) => pick({ branch, year: event.target.value ? Number(event.target.value) : "", section: "" })} className={selectClass}>
          <option value="">Select</option>
          {yearsOf(branch).map((option) => <option key={option} value={option}>{classLabel(option)}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="rc-section" className={labelClass}>Section</label>
        <select id="rc-section" value={section} disabled={!year} onChange={(event) => pick({ branch, year, section: event.target.value })} className={selectClass}>
          <option value="">Select</option>
          {sections.map((option) => <option key={option}>{option}</option>)}
        </select>
      </div>
    </>
  );
}

function TeacherClassPicker({ onChange }: { onChange: (cls: ClassKey | null) => void }) {
  const [classes, setClasses] = useState<ClassKey[] | null>(null);
  const [chosen, setChosen] = useState(0);

  useEffect(() => {
    // In a school this lists the classes they are class teacher of.
    sendJson<{ teaching: { branch: string; year: number; sections: string[] }[] }>("/api/teachers/me/classes?includeCovering=true")
      .then(({ teaching }) => {
        const list = teaching.flatMap(({ branch, year, sections }) => sections.map((section) => ({ branch, year, section })));
        setClasses(list);
        onChange(list[0] ?? null);
      })
      .catch(() => setClasses([]));
  }, [onChange]);

  if (classes?.length === 0) return <p className="text-sm text-gray-500 sm:col-span-1 lg:col-span-3">You aren&apos;t a class teacher yet. An admin can set this on the class page.</p>;
  return (
    <div>
      <label htmlFor="rc-class" className={labelClass}>Your class</label>
      <select id="rc-class" value={chosen} disabled={!classes} onChange={(event) => { const index = Number(event.target.value); setChosen(index); onChange(classes![index]); }} className={selectClass}>
        {(classes ?? []).map((cls, index) => <option key={fullClassName(cls) + cls.branch} value={index}>{fullClassName(cls)}</option>)}
      </select>
    </div>
  );
}
