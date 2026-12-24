"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { DiaryDays, WeekButtons, type DiaryItem, type DiaryWeek } from "@/components/shared/diary/DiaryDays";
import { PageHeader } from "@/components/ui/PageHeader";
import { messageOf, sendJson } from "@/lib/sendJson";
import { fullClassName } from "@/lib/terms";
import { collegeDateISO } from "@/lib/utils";

interface ClassKey { branch: string; year: number; section: string }
interface MyClasses { teaching: { branch: string; year: number; sections: string[] }[]; subjects: string[] }

const inputClass = "w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500 disabled:opacity-50";
const labelClass = "mb-1 block text-xs font-medium text-gray-600";
const flatten = (data: MyClasses): ClassKey[] => data.teaching.flatMap(({ branch, year, sections }) => sections.map((section) => ({ branch, year, section })));
const keyOf = (cls: ClassKey) => `${cls.branch}|${cls.year}|${cls.section}`;

export default function TeacherDiaryPage() {
  const today = collegeDateISO();
  const [classes, setClasses] = useState<ClassKey[] | null>(null);
  const [subjects, setSubjects] = useState<string[]>([]);
  const [chosen, setChosen] = useState(0);
  const [until, setUntil] = useState("");
  const [week, setWeek] = useState<DiaryWeek | null>(null);
  const [kind, setKind] = useState<"homework" | "note">("homework");
  const [subject, setSubject] = useState("");
  const [date, setDate] = useState(today);
  const [dueDate, setDueDate] = useState("");
  const [body, setBody] = useState("");
  const [deleting, setDeleting] = useState<DiaryItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    // Classes they teach, plus the one they're class teacher of.
    Promise.all([sendJson<MyClasses>("/api/teachers/me/classes"), sendJson<MyClasses>("/api/teachers/me/classes?includeCovering=true")])
      .then(([taught, own]) => {
        const all = new Map([...flatten(own), ...flatten(taught)].map((cls) => [keyOf(cls), cls]));
        setClasses([...all.values()]);
        setSubjects(taught.subjects);
        setSubject(taught.subjects[0] ?? "");
      })
      .catch((reason) => { setClasses([]); setError(messageOf(reason)); });
  }, []);

  const cls = classes?.[chosen];
  const load = useCallback(async () => {
    if (!cls) return null;
    const query = new URLSearchParams({ branch: cls.branch, year: String(cls.year), section: cls.section, ...(until && { until }) });
    return sendJson<DiaryWeek>(`/api/diary?${query}`);
  }, [cls, until]);

  useEffect(() => {
    let current = true;
    setWeek(null);
    setDeleting(null);
    load().then((data) => current && setWeek(data)).catch((reason) => current && setError(messageOf(reason)));
    return () => { current = false; };
  }, [load]);

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await action();
      setWeek(await load());
      setMessage(done);
      return true;
    } catch (reason) {
      setError(messageOf(reason));
      return false;
    } finally {
      setBusy(false);
      setDeleting(null);
    }
  }

  async function add(event: FormEvent) {
    event.preventDefault();
    if (!cls) return;
    const entry = { ...cls, date, kind, subject, body, ...(kind === "homework" && dueDate && { dueDate }) };
    const saved = await run(() => sendJson("/api/diary", "POST", entry), "Added. Students and parents have been notified.");
    if (saved) { setBody(""); setDueDate(""); }
  }

  return (
    <div className="space-y-5">
      <PageHeader title="Diary" subtitle="Write homework and notes for your classes. Students and parents see them straight away." />
      {classes?.length === 0 && !error && <p className="text-sm text-gray-500">You don&apos;t have a class yet. An admin can add one on your teacher page.</p>}
      {cls && (
        <form onSubmit={add} className="grid grid-cols-1 gap-4 rounded-xl border border-gray-200 bg-white p-5 sm:grid-cols-2 lg:grid-cols-5" data-tour="diary-form">
          <div>
            <label htmlFor="d-class" className={labelClass}>Class</label>
            <select id="d-class" value={chosen} onChange={(event) => { setChosen(Number(event.target.value)); setUntil(""); setMessage(""); }} className={inputClass}>
              {classes!.map((option, index) => <option key={keyOf(option)} value={index}>{fullClassName(option)}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="d-kind" className={labelClass}>Type</label>
            <select id="d-kind" value={kind} onChange={(event) => setKind(event.target.value as "homework" | "note")} className={inputClass}>
              <option value="homework">Homework</option>
              <option value="note">Note</option>
            </select>
          </div>
          <div>
            <label htmlFor="d-subject" className={labelClass}>Subject</label>
            <select id="d-subject" value={subject} onChange={(event) => setSubject(event.target.value)} className={inputClass}>
              {subjects.map((option) => <option key={option}>{option}</option>)}
              <option value="">General</option>
            </select>
          </div>
          <div>
            <label htmlFor="d-date" className={labelClass}>Date</label>
            <input id="d-date" type="date" required max={today} value={date} onChange={(event) => setDate(event.target.value)} className={inputClass} />
          </div>
          <div>
            <label htmlFor="d-due" className={labelClass}>Due (optional)</label>
            <input id="d-due" type="date" min={date} disabled={kind !== "homework"} value={dueDate} onChange={(event) => setDueDate(event.target.value)} className={inputClass} />
          </div>
          <div className="sm:col-span-2 lg:col-span-5">
            <label htmlFor="d-body" className={labelClass}>{kind === "homework" ? "Homework" : "Note"}</label>
            <textarea id="d-body" required rows={3} maxLength={1000} value={body} onChange={(event) => setBody(event.target.value)} className={inputClass} />
          </div>
          <div className="sm:col-span-2 lg:col-span-5">
            <button type="submit" disabled={busy || !body.trim()} className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-medium text-white hover:bg-orange-700 disabled:opacity-50">Add to diary</button>
          </div>
        </form>
      )}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {message && <p role="status" className="text-sm text-green-700">{message}</p>}
      {deleting && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-5 py-3 text-sm text-red-800">
          Delete &ldquo;{deleting.body.slice(0, 60)}&rdquo; for everyone?
          <button type="button" disabled={busy} onClick={() => run(() => sendJson(`/api/diary?id=${deleting.id}`, "DELETE"), "Deleted.")} className="rounded-lg bg-red-600 px-3 py-1.5 text-white hover:bg-red-700 disabled:opacity-50">Yes, delete</button>
          <button type="button" onClick={() => setDeleting(null)} className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-gray-600">Cancel</button>
        </div>
      )}
      {week && (
        <>
          <WeekButtons week={week} onChange={setUntil} />
          {week.entries.length === 0 ? <p className="text-sm text-gray-500">Nothing in this class&apos;s diary for these days.</p> : <DiaryDays entries={week.entries} onDelete={setDeleting} />}
        </>
      )}
    </div>
  );
}
