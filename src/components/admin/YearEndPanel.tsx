"use client";

import { useCallback, useEffect, useState } from "react";
import { classLabel, yearsOf } from "@/lib/academics";
import { useDepartments } from "@/hooks/useDepartments";

interface Review {
  academicYear: string;
  outcomes: { value: string; label: string }[];
  blockedBy: string | null;
  students: { _id: string; name: string; rollNo: string }[];
}
interface Leaver { _id: string; name: string; rollNo: string; lastClass: string; leftAt?: string }

const STAY = "stay";
const selectClass = "w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-orange-500 disabled:opacity-50 disabled:bg-gray-50";
const labelClass = "block text-xs font-medium text-gray-600 mb-1";

async function send<T>(url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, {
    credentials: "include",
    ...(body !== undefined && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error ?? "Something went wrong. Please try again.");
  return result as T;
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong. Please try again.");

export default function YearEndPanel() {
  const { departments } = useDepartments();
  const [branch, setBranch] = useState("");
  const [year, setYear] = useState<number | "">("");
  const [section, setSection] = useState("");
  const [sections, setSections] = useState<string[]>([]);
  const [review, setReview] = useState<Review | null>(null);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [leavers, setLeavers] = useState<Leaver[]>([]);

  const loadLeavers = useCallback(() => {
    send<Leaver[]>("/api/admin/year-end/restore").then(setLeavers).catch(() => setLeavers([]));
  }, []);
  useEffect(loadLeavers, [loadLeavers]);

  useEffect(() => {
    setSection("");
    setSections([]);
    if (!branch || !year) return;
    let current = true;
    send<string[]>(`/api/admin/sections?branch=${encodeURIComponent(branch)}&year=${year}`)
      .then((data) => current && setSections(data))
      .catch((reason) => current && setError(messageOf(reason)));
    return () => { current = false; };
  }, [branch, year]);

  useEffect(() => {
    setReview(null);
    setConfirming(false);
    if (!branch || !year || !section) return;
    let current = true;
    setError("");
    setMessage("");
    send<Review>(`/api/admin/year-end?branch=${encodeURIComponent(branch)}&year=${year}&section=${encodeURIComponent(section)}`)
      .then((data) => {
        if (!current) return;
        setReview(data);
        setChoices(Object.fromEntries(data.students.map((student) => [student._id, data.outcomes[0].value])));
      })
      .catch((reason) => current && setError(messageOf(reason)));
    return () => { current = false; };
  }, [branch, year, section]);

  async function save() {
    if (!review) return;
    setSaving(true);
    setError("");
    try {
      const done = await send<{ moved: number; stayed: number; left: number }>("/api/admin/year-end", {
        branch, year, section,
        moves: review.students.map((student) => ({ userId: student._id, outcome: choices[student._id] })),
      });
      setMessage(`Done: ${done.moved} moved up, ${done.stayed} stayed, ${done.left} left.`);
      setReview({ ...review, students: [] });
      setConfirming(false);
      loadLeavers();
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setSaving(false);
    }
  }

  async function restore(leaver: Leaver) {
    setError("");
    try {
      await send("/api/admin/year-end/restore", { userId: leaver._id });
      setMessage(`${leaver.name} is back in ${leaver.lastClass}.`);
      loadLeavers();
    } catch (reason) {
      setError(messageOf(reason));
    }
  }

  const staying = Object.values(choices).filter((choice) => choice === STAY).length;

  return (
    <div className="p-6 space-y-5 max-w-3xl">
      <div>
        <h1 className="text-xl font-bold text-gray-900">Year End</h1>
        <p className="text-sm text-gray-500 mt-0.5">
          Move each class up once final results are out. Start with Class 12 and work down. Changes happen straight away.
        </p>
      </div>

      <div className="rounded-xl border border-gray-200 bg-white p-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor="year-end-stage" className={labelClass}>Stage</label>
          <select id="year-end-stage" value={branch} onChange={(e) => { setBranch(e.target.value); setYear(""); }} className={selectClass}>
            <option value="">Select</option>
            {departments.map((stage) => <option key={stage.slug} value={stage.name}>{stage.label || stage.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="year-end-class" className={labelClass}>Class</label>
          <select id="year-end-class" value={year} onChange={(e) => setYear(e.target.value ? Number(e.target.value) : "")} disabled={!branch} className={selectClass}>
            <option value="">Select</option>
            {yearsOf(branch).map((option) => <option key={option} value={option}>{classLabel(option)}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="year-end-section" className={labelClass}>Section</label>
          <select id="year-end-section" value={section} onChange={(e) => setSection(e.target.value)} disabled={sections.length === 0} className={selectClass}>
            <option value="">{branch && year && sections.length === 0 ? "No sections found" : "Select"}</option>
            {sections.map((option) => <option key={option} value={option}>{option}</option>)}
          </select>
        </div>
      </div>

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {message && <p role="status" className="text-sm font-medium text-green-700">{message}</p>}

      {review && review.students.length === 0 && !message && (
        <div className="rounded-xl border border-dashed border-gray-300 p-10 text-center text-sm text-gray-500">
          This class is already done for {review.academicYear}.
        </div>
      )}

      {review && review.students.length > 0 && (
        <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
          <div className="px-5 py-3 bg-gray-50 border-b border-gray-100 text-sm font-semibold text-gray-700">
            {review.students.length} students, getting ready for {review.academicYear}
          </div>
          {review.blockedBy && (
            <p className="px-5 py-3 text-sm text-amber-800 bg-amber-50 border-b border-amber-100">
              Finish {review.blockedBy} first, so the two classes don&apos;t get mixed.
            </p>
          )}
          <div className="divide-y divide-gray-100">
            {review.students.map((student) => (
              <div key={student._id} className="px-5 py-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-medium text-gray-800">{student.name}</p>
                  <p className="text-xs text-gray-500">{student.rollNo}</p>
                </div>
                <select
                  aria-label={`What happens to ${student.name}`}
                  value={choices[student._id]}
                  onChange={(e) => { setChoices({ ...choices, [student._id]: e.target.value }); setConfirming(false); }}
                  className={`${selectClass} sm:w-60`}
                >
                  {review.outcomes.map((outcome) => <option key={outcome.value} value={outcome.value}>{outcome.label}</option>)}
                </select>
              </div>
            ))}
          </div>
          <div className="px-5 py-4 border-t border-gray-100 flex flex-wrap items-center justify-end gap-3">
            {confirming && (
              <>
                <p className="text-sm text-gray-700 mr-auto">
                  {review.students.length - staying} will move on and {staying} will stay. Save this?
                </p>
                <button onClick={() => setConfirming(false)} className="text-sm font-medium px-4 py-2 rounded-lg border border-gray-200 hover:bg-gray-50">Cancel</button>
              </>
            )}
            <button
              onClick={() => (confirming ? save() : setConfirming(true))}
              disabled={saving || Boolean(review.blockedBy)}
              className="bg-orange-600 hover:bg-orange-700 text-white text-sm font-medium px-6 py-2 rounded-lg transition-colors disabled:opacity-60"
            >
              {saving ? "Saving…" : confirming ? "Yes, save" : "Review and save"}
            </button>
          </div>
        </div>
      )}

      {leavers.length > 0 && (
        <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
          <div className="px-5 py-3 bg-gray-50 border-b border-gray-100">
            <h2 className="text-sm font-semibold text-gray-700">Students who have left</h2>
            <p className="text-xs text-gray-500 mt-0.5">Their records are kept, but they can&apos;t log in.</p>
          </div>
          <div className="divide-y divide-gray-100">
            {leavers.map((leaver) => (
              <div key={leaver._id} className="px-5 py-3 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-gray-800">{leaver.name}</p>
                  <p className="text-xs text-gray-500">
                    {leaver.rollNo}, {leaver.lastClass}{leaver.leftAt ? `, left ${new Date(leaver.leftAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}` : ""}
                  </p>
                </div>
                <button onClick={() => restore(leaver)} className="text-sm font-medium px-3 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50">Bring back</button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
