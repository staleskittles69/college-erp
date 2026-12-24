"use client";

import { useEffect, useState } from "react";
import { PageHeader } from "@/components/ui/PageHeader";
import { TEST_TYPES } from "@/lib/academics";
import { messageOf, sendJson } from "@/lib/sendJson";
import { currentTerm, fullClassName, yearName } from "@/lib/terms";

interface ClassKey { branch: string; year: number; section: string }
interface ClassMarks { max: number | null; students: { id: string; name: string; rollNo: string; obtained: number | null }[] }

const inputClass = "w-full text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-orange-500 disabled:opacity-50";
const labelClass = "block text-xs font-medium text-gray-600 mb-1";

// School copies only (see SCHOOL_ONLY_PATHS in shared/modules.ts).
export default function TeacherMarksPage() {
  const now = currentTerm();
  const [classes, setClasses] = useState<ClassKey[] | null>(null);
  const [subjects, setSubjects] = useState<string[]>([]);
  const [chosen, setChosen] = useState(0);
  const [subject, setSubject] = useState("");
  const [examType, setExamType] = useState(TEST_TYPES[0]);
  const [term, setTerm] = useState<number>(now.term);
  const [students, setStudents] = useState<ClassMarks["students"] | null>(null);
  const [marks, setMarks] = useState<Record<string, string>>({});
  const [max, setMax] = useState("100");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    sendJson<{ teaching: { branch: string; year: number; sections: string[] }[]; subjects: string[] }>("/api/teachers/me/classes")
      .then((data) => {
        setClasses(data.teaching.flatMap(({ branch, year, sections }) => sections.map((section) => ({ branch, year, section }))));
        setSubjects(data.subjects);
        setSubject(data.subjects[0] ?? "");
      })
      .catch((reason) => { setClasses([]); setError(messageOf(reason)); });
  }, []);

  const cls = classes?.[chosen];

  useEffect(() => {
    setStudents(null);
    setMessage("");
    if (!cls || !subject) return;
    let current = true;
    setError("");
    const query = new URLSearchParams({ branch: cls.branch, year: String(cls.year), section: cls.section, subject, examType, term: String(term) });
    sendJson<ClassMarks>(`/api/teachers/marks?${query}`)
      .then((data) => {
        if (!current) return;
        setStudents(data.students);
        setMax(String(data.max ?? 100));
        setMarks(Object.fromEntries(data.students.map((student) => [student.id, student.obtained === null ? "" : String(student.obtained)])));
      })
      .catch((reason) => current && setError(messageOf(reason)));
    return () => { current = false; };
  }, [cls, subject, examType, term]);

  const maxNumber = Number(max);
  const tooHigh = (value: string) => value !== "" && (Number(value) > maxNumber || Number(value) < 0);
  const invalid = !(maxNumber > 0) || Object.values(marks).some(tooHigh);

  async function save() {
    if (!cls || !students) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const { saved } = await sendJson<{ saved: number }>("/api/teachers/marks", "PUT", {
        ...cls, subject, examType, term, max: maxNumber,
        entries: students.map(({ id }) => ({ studentId: id, obtained: marks[id] === "" ? null : Number(marks[id]) })),
      });
      setMessage(`Saved marks for ${saved} student${saved === 1 ? "" : "s"}.`);
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader title="Marks" subtitle={`Enter one exam's marks for a whole class. School year ${yearName(now.academicYear)}.`} />
      {classes && (classes.length === 0 || subjects.length === 0) ? (
        <p className="text-sm text-gray-500">You need at least one class and one subject to enter marks. An admin can add them on your teacher page.</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 rounded-xl border border-gray-200 bg-white p-5 sm:grid-cols-2 lg:grid-cols-5" data-tour="class-picker">
          <div>
            <label htmlFor="m-class" className={labelClass}>Class</label>
            <select id="m-class" value={chosen} disabled={!classes} onChange={(event) => setChosen(Number(event.target.value))} className={inputClass}>
              {(classes ?? []).map((option, index) => <option key={fullClassName(option) + option.branch} value={index}>{fullClassName(option)}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="m-subject" className={labelClass}>Subject</label>
            <select id="m-subject" value={subject} onChange={(event) => setSubject(event.target.value)} className={inputClass}>
              {subjects.map((option) => <option key={option}>{option}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="m-exam" className={labelClass}>Exam</label>
            <select id="m-exam" value={examType} onChange={(event) => setExamType(event.target.value)} className={inputClass}>
              {TEST_TYPES.map((option) => <option key={option}>{option}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="m-term" className={labelClass}>Term</label>
            <select id="m-term" value={term} onChange={(event) => setTerm(Number(event.target.value))} className={inputClass}>
              <option value={1}>Term 1</option>
              <option value={2}>Term 2</option>
            </select>
          </div>
          <div>
            <label htmlFor="m-max" className={labelClass}>Marks out of</label>
            <input id="m-max" type="number" min={1} max={1000} value={max} onChange={(event) => setMax(event.target.value)} className={inputClass} />
          </div>
        </div>
      )}

      {students && (students.length === 0 ? (
        <p className="text-sm text-gray-500">No students in this class.</p>
      ) : (
        <section className="overflow-hidden rounded-xl border border-gray-200 bg-white">
          <p className="border-b border-gray-100 px-5 py-3 text-sm text-gray-600">Leave a mark blank if it isn&apos;t ready. Enter 0 for a student who missed the exam.</p>
          <ul className="divide-y divide-gray-100">
            {students.map((student) => (
              <li key={student.id} className="flex items-center justify-between gap-3 px-5 py-3">
                <label htmlFor={`mark-${student.id}`} className="min-w-0 text-sm">
                  <span className="font-medium text-gray-800">{student.name}</span> <span className="text-xs text-gray-500">{student.rollNo}</span>
                </label>
                <span className="flex shrink-0 items-center gap-2 text-sm text-gray-500">
                  <input
                    id={`mark-${student.id}`}
                    type="number"
                    min={0}
                    max={maxNumber || undefined}
                    step="any"
                    inputMode="decimal"
                    value={marks[student.id] ?? ""}
                    aria-invalid={tooHigh(marks[student.id] ?? "")}
                    onChange={(event) => { setMarks({ ...marks, [student.id]: event.target.value }); setMessage(""); }}
                    className={`w-20 rounded-lg border px-2 py-1.5 text-right text-gray-800 focus:outline-none focus:ring-2 focus:ring-orange-500 ${tooHigh(marks[student.id] ?? "") ? "border-red-500" : "border-gray-200"}`}
                  />
                  / {max || "?"}
                </span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-3 border-t border-gray-100 px-5 py-4">
            <button onClick={save} disabled={saving || invalid} className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-medium text-white hover:bg-orange-700 disabled:opacity-50">{saving ? "Saving..." : "Save marks"}</button>
            {invalid && <span className="text-sm text-red-600">Marks must be between 0 and {max || "the total"}.</span>}
          </div>
        </section>
      ))}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {message && <p role="status" className="text-sm text-green-700">{message}</p>}
    </div>
  );
}
