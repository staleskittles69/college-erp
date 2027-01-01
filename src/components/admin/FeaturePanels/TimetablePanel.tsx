"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { DAYS, PERIODS, PERIOD_TIMES, YEARS, yearLabel, yearsOf } from "@/lib/academics";
import { useDepartments } from "@/hooks/useDepartments";
import { useSubjectOptions } from "@/hooks/useSubjectOptions";

interface Slot { id: string; day: string; period: number; subject: string; }
interface TimetableRow { _id: string; dayOfWeek: number; slots: { subject: string; period?: number; time?: string; room?: string }[]; }

const SUBJECT_COLORS: Record<string, string> = {
  "Mathematics I": "bg-orange-50 border-orange-200 text-orange-700",
  "Mathematics II": "bg-orange-50 border-orange-200 text-orange-700",
  Physics: "bg-orange-50 border-orange-200 text-orange-700",
  Chemistry: "bg-purple-50 border-purple-200 text-purple-700",
  English: "bg-green-50 border-green-200 text-green-700",
  "Engineering Workshop": "bg-orange-50 border-orange-200 text-orange-700",
};

const DAY_INDEX: Record<string, number> = Object.fromEntries(DAYS.map((day, index) => [day, index]));
const EMPTY_FORM = { day: DAYS[0], period: PERIODS[0], subject: "" };

interface TimetablePanelProps { context?: string; }

export default function TimetablePanel({ context }: TimetablePanelProps) {
  const [slots, setSlots] = useState<Slot[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const { branches } = useDepartments();
  const [branch, setBranch] = useState(branches[0]);
  const [year, setYear] = useState(String(YEARS[0]));
  const [section, setSection] = useState("1");

  const [loading, setLoading] = useState(false);
  const [syncStatus, setSyncStatus] = useState<"" | "syncing" | "synced" | "error">("");
  const [loadError, setLoadError] = useState(false);

  // Every save rewrites the whole week for the selected class, so editing is only allowed once
  // that exact class has loaded. Otherwise a failed or still-pending load would leave another
  // class's slots on screen, and the next edit would save them over this class.
  const classKey = `${branch}|${year}|${section}`;
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const latestLoadRef = useRef("");
  const ready = loadedKey === classKey && !loading;

  // The department's subjects, plus the slot's own subject when editing one saved under an older name.
  const departmentSubjects = useSubjectOptions(branch);
  const subjectOptions = form.subject && !departmentSubjects.includes(form.subject) ? [form.subject, ...departmentSubjects] : departmentSubjects;

  function openAdd() { if (!ready) return; setEditingId(null); setForm(EMPTY_FORM); setShowModal(true); }
  function openAddAt(day: string, period: number) { setEditingId(null); setForm({ day, period, subject: "" }); setShowModal(true); }
  function openEdit(slot: Slot) { setEditingId(slot.id); setForm({ day: slot.day, period: slot.period, subject: slot.subject }); setShowModal(true); }

  function handleDelete(id: string) {
    const updated = slots.filter((slot) => slot.id !== id);
    setSlots(updated);
    setShowModal(false);
    persistToDB(updated);
  }

  function handleSave() {
    if (!form.subject.trim()) return;
    const updated = editingId
      ? slots.map((slot) => (slot.id === editingId ? { ...slot, ...form } : slot))
      : [
          ...slots.filter((slot) => !(slot.day === form.day && slot.period === form.period)),
          // eslint-disable-next-line react-hooks/purity -- runs when Save is clicked, not while rendering
          { id: Date.now().toString(), ...form },
        ];
    setSlots(updated);
    setShowModal(false);
    persistToDB(updated);
  }

  const loadFromDB = useCallback(async () => {
    const key = classKey;
    latestLoadRef.current = key;
    setLoading(true);
    setSyncStatus("");
    setLoadError(false);
    setLoadedKey(null);
    setSlots([]);
    try {
      const response = await fetch(
        `/api/timetable?branch=${branch}&semester=${year}&section=${encodeURIComponent(`Section ${section}`)}`,
        { credentials: "include" }
      );
      if (latestLoadRef.current !== key) return; // the admin has already picked another class
      if (!response.ok) { setLoadError(true); return; }
      const rows: TimetableRow[] = await response.json();
      const loaded: Slot[] = [];
      rows.forEach((row) => {
        const dayName = DAYS[row.dayOfWeek];
        if (!dayName) return;
        row.slots.forEach((slot, slotIndex) => {
          loaded.push({
            id: `${row._id}-${slotIndex}`,
            day: dayName,
            period: slot.period ?? slotIndex + 1,
            subject: slot.subject,
          });
        });
      });
      if (latestLoadRef.current !== key) return;
      setSlots(loaded);
      setLoadedKey(key);
    } catch {
      if (latestLoadRef.current === key) setLoadError(true);
    } finally {
      if (latestLoadRef.current === key) setLoading(false);
    }
  }, [branch, year, section, classKey]);

  useEffect(() => {
    loadFromDB();
  }, [loadFromDB]);

  // Persists every day of the week (not just days with slots) so a deleted slot
  // actually clears its day's row in the DB instead of leaving it stale.
  async function persistToDB(updatedSlots: Slot[]) {
    if (!ready) return;
    setSyncStatus("syncing");
    const byDay: Record<number, Array<{ subject: string; period: number; time: string; room: string }>> = {};
    DAYS.forEach((_, dayIdx) => { byDay[dayIdx] = []; });
    updatedSlots.forEach((slot) => {
      const dayIdx = DAY_INDEX[slot.day] ?? 0;
      byDay[dayIdx].push({ subject: slot.subject, period: slot.period, time: PERIOD_TIMES[slot.period] ?? "", room: "" });
    });
    try {
      const results = await Promise.all(
        Object.entries(byDay).map(([dayIdx, daySlots]) =>
          fetch("/api/timetable", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({
              branch: branch.toUpperCase(),
              semester: parseInt(year, 10),
              section: `Section ${section}`,
              dayOfWeek: parseInt(dayIdx, 10),
              slots: daySlots,
            }),
          })
        )
      );
      setSyncStatus(results.every((result) => result.ok) ? "synced" : "error");
    } catch {
      setSyncStatus("error");
    }
  }

  return (
    <>
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-100">
          <div className="flex items-center justify-between gap-4 mb-3">
            <div>
              <h3 className="font-semibold text-gray-800">Timetable Editor</h3>
              {context && <p className="text-xs text-gray-500 mt-0.5">{context}</p>}
            </div>
            <button
              onClick={openAdd}
              disabled={!ready}
              data-tour="timetable-add"
              className="px-4 py-1.5 bg-orange-600 text-white text-sm rounded-lg hover:bg-orange-700 transition-colors font-medium disabled:opacity-50 disabled:cursor-not-allowed"
            >
              + Add/Edit Slot
            </button>
          </div>

          <div className="flex items-center gap-3 flex-wrap" data-tour="timetable-class">
            <select value={branch} onChange={(e) => {
              setBranch(e.target.value);
              if (!yearsOf(e.target.value).includes(Number(year))) setYear(String(yearsOf(e.target.value)[0]));
            }}
              className="text-sm border border-gray-200 rounded-lg px-2 py-1.5 text-gray-600 focus:outline-none focus:ring-2 focus:ring-orange-500/20">
              {branches.map((branchOption) => <option key={branchOption}>{branchOption}</option>)}
            </select>
            <select value={year} onChange={(e) => setYear(e.target.value)}
              className="text-sm border border-gray-200 rounded-lg px-2 py-1.5 text-gray-600 focus:outline-none focus:ring-2 focus:ring-orange-500/20">
              {yearsOf(branch).map((yearOption) => <option key={yearOption} value={yearOption}>{yearLabel(yearOption)}</option>)}
            </select>
            <div className="flex items-center gap-1.5">
              <span className="text-sm text-gray-500">Section</span>
              <input type="number" min={1} value={section} onChange={(e) => setSection(e.target.value)}
                className="w-16 text-sm border border-gray-200 rounded-lg px-2 py-1.5 text-gray-600 focus:outline-none focus:ring-2 focus:ring-orange-500/20" />
            </div>
            {loading && <span className="text-xs text-gray-400">Loading…</span>}
            {!loading && syncStatus === "syncing" && <span className="text-xs text-gray-400">Saving…</span>}
            {!loading && syncStatus === "synced" && <span className="text-xs text-green-600 font-medium">✓ Saved</span>}
            {!loading && syncStatus === "error" && <span className="text-xs text-red-600 font-medium">Error saving — try again</span>}
            {!loading && loadError && (
              <span className="text-xs text-red-600 font-medium">
                Couldn&apos;t load this class&apos;s timetable, so editing is off.{" "}
                <button onClick={loadFromDB} className="underline hover:text-red-800">Try again</button>
              </span>
            )}
          </div>
        </div>

        <div className="overflow-x-auto" data-tour="timetable-grid">
          <table className="w-full min-w-[820px] border-collapse">
            <thead>
              <tr>
                <th className="px-3 py-2.5 bg-gray-50 border-b border-r border-gray-100 text-left w-28">
                  <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Day</span>
                </th>
                {PERIODS.map((period) => (
                  <th key={period} className="px-3 py-2.5 bg-gray-50 border-b border-gray-100 text-center">
                    <p className="text-xs font-semibold text-gray-600 uppercase tracking-wider">Period {period}</p>
                    <p className="text-[10px] text-gray-400 normal-case">{PERIOD_TIMES[period]}</p>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {DAYS.map((day) => (
                <tr key={day} className="border-b border-gray-100 last:border-b-0">
                  <td className="px-3 py-2 border-r border-gray-100 align-top">
                    <p className="text-xs font-semibold text-gray-600">{day}</p>
                  </td>
                  {PERIODS.map((period) => {
                    const slot = slots.find((s) => s.day === day && s.period === period);
                    return (
                      <td key={period} className="p-1.5 align-top">
                        <button
                          onClick={() => (slot ? openEdit(slot) : openAddAt(day, period))}
                          disabled={!ready}
                          className={`w-full min-h-[56px] rounded-lg border text-xs text-left p-2 transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                            slot
                              ? `${SUBJECT_COLORS[slot.subject] ?? "bg-gray-50 border-gray-200 text-gray-700"} hover:opacity-80`
                              : "border-dashed border-gray-200 text-gray-300 hover:border-orange-300 hover:text-orange-400"
                          }`}
                        >
                          {slot ? <span className="font-semibold leading-snug">{slot.subject}</span> : <span>+ Add</span>}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {slots.length === 0 && ready && (
          <div className="px-6 py-8 text-center text-sm text-gray-400 border-t border-gray-100">
            No slots yet for this class — click any empty period to add one.
          </div>
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl border border-gray-200 p-6 w-full max-w-md shadow-xl">
            <h3 className="font-semibold text-gray-800 mb-4">{editingId ? "Edit Slot" : "Add Slot"}</h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Day</label>
                <select value={form.day} onChange={(e) => setForm({ ...form, day: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500/20 text-gray-600">
                  {DAYS.map((dayOption) => <option key={dayOption}>{dayOption}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Period</label>
                <select value={form.period} onChange={(e) => setForm({ ...form, period: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500/20 text-gray-600">
                  {PERIODS.map((periodOption) => <option key={periodOption} value={periodOption}>Period {periodOption} ({PERIOD_TIMES[periodOption]})</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Subject</label>
                <select value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500/20 text-gray-600">
                  <option value="">Select subject…</option>
                  {subjectOptions.map((subjectOption) => <option key={subjectOption} value={subjectOption}>{subjectOption}</option>)}
                </select>
                {subjectOptions.length === 0 && (
                  <p className="text-[11px] text-amber-600 mt-1">No subjects mapped for {branch} · {yearLabel(year)} yet.</p>
                )}
              </div>
            </div>
            <div className="flex items-center justify-between mt-5 pt-4 border-t border-gray-100">
              {editingId ? (
                <button onClick={() => handleDelete(editingId)}
                  className="px-3 py-2 text-sm text-red-500 hover:text-red-700 font-medium">Delete</button>
              ) : <span />}
              <div className="flex gap-2">
                <button onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors">Cancel</button>
                <button onClick={handleSave} disabled={!form.subject.trim()}
                  className="px-5 py-2 bg-orange-600 text-white text-sm rounded-lg hover:bg-orange-700 transition-colors font-medium disabled:opacity-50">
                  {editingId ? "Save Changes" : "Add Slot"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
