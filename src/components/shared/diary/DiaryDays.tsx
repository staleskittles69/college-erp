"use client";

export interface DiaryItem {
  id: string;
  date: string;
  kind: "homework" | "note";
  subject: string;
  body: string;
  dueDate: string | null;
  teacherName: string;
  mine?: boolean;
}
export interface DiaryWeek { from: string; until: string; earlier: string | null; later: string | null; entries: DiaryItem[] }

const showDay = (iso: string, long = false) =>
  new Date(iso).toLocaleDateString("en-IN", { ...(long && { weekday: "long" }), day: "numeric", month: long ? "long" : "short", timeZone: "UTC" });
const buttonClass = "rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50 disabled:opacity-50";

export function WeekButtons({ week, onChange }: { week: DiaryWeek; onChange: (until: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-3" data-tour="diary-week">
      <button type="button" disabled={!week.earlier} onClick={() => onChange(week.earlier!)} className={buttonClass}>Earlier</button>
      <span className="text-sm font-medium text-gray-700">{showDay(week.from)} to {showDay(week.until)}</span>
      <button type="button" disabled={!week.later} onClick={() => onChange(week.later!)} className={buttonClass}>Later</button>
    </div>
  );
}

/** Diary entries grouped by day, newest day first. */
export function DiaryDays({ entries, onDelete }: { entries: DiaryItem[]; onDelete?: (entry: DiaryItem) => void }) {
  const days = [...new Set(entries.map((entry) => entry.date))];
  return (
    <div className="space-y-4">
      {days.map((day) => (
        <section key={day} className="overflow-hidden rounded-xl border border-gray-200 bg-white">
          <h2 className="border-b border-gray-100 px-5 py-3 text-sm font-semibold text-gray-800">{showDay(day, true)}</h2>
          <ul className="divide-y divide-gray-100">
            {entries.filter((entry) => entry.date === day).map((entry) => (
              <li key={entry.id} className="px-5 py-4 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-medium text-gray-900">{entry.kind === "homework" ? "Homework" : "Note"}{entry.subject && `: ${entry.subject}`}</p>
                  {entry.mine && onDelete && (
                    <button type="button" onClick={() => onDelete(entry)} className="shrink-0 text-xs text-red-600 hover:underline">Delete</button>
                  )}
                </div>
                <p className="mt-1 whitespace-pre-line break-words text-gray-700">{entry.body}</p>
                <p className="mt-2 text-xs text-gray-500">{entry.teacherName}{entry.dueDate && ` · Due ${showDay(entry.dueDate)}`}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
