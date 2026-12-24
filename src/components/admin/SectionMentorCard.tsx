"use client";

import { say, IS_SCHOOL } from "@/shared/institution";
import { useEffect, useMemo, useState } from "react";
import { UserCheck } from "lucide-react";

interface TeacherOption {
  id: string;
  name: string;
  department: string;
  teaching: { branch: string; year: number; sections: string[] }[];
}

interface SectionMentorCardProps {
  branch: string;
  year: number;
  section: string;
}

// Shows and sets the section's mentor, the teacher who approves students' gate pass requests first.
export default function SectionMentorCard({ branch, year, section }: SectionMentorCardProps) {
  const [mentor, setMentor] = useState<{ teacherId: string | null; name: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [teachers, setTeachers] = useState<TeacherOption[] | null>(null);
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const query = `branch=${encodeURIComponent(branch)}&year=${year}&section=${encodeURIComponent(section)}`;

  useEffect(() => {
    setLoading(true);
    fetch(`/api/admin/section-mentor?${query}`, { credentials: "include" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { mentor: { teacherId: string | null; name: string } | null } | null) => setMentor(data?.mentor ?? null))
      .catch(() => setMentor(null))
      .finally(() => setLoading(false));
  }, [query]);

  function startEditing() {
    setEditing(true);
    setError("");
    setSelected(mentor?.teacherId ?? "");
    if (teachers) return;
    fetch("/api/teachers", { credentials: "include" })
      .then((response) => (response.ok ? response.json() : []))
      .then((data: TeacherOption[]) => setTeachers(data))
      .catch(() => setTeachers([]));
  }

  // Teachers who already teach this section are listed first.
  const [teachesHere, others] = useMemo(() => {
    const all = teachers ?? [];
    const here = all.filter((teacher) =>
      teacher.teaching.some((entry) => entry.branch === branch && entry.year === year && entry.sections.includes(section))
    );
    return [here, all.filter((teacher) => !here.includes(teacher))];
  }, [teachers, branch, year, section]);

  async function save(teacherId: string | null) {
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/admin/section-mentor", {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ branch, year, section, teacherId }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(result.error ?? "Could not save.");
        return;
      }
      setMentor(result.mentor);
      setEditing(false);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5 mb-4" data-tour="section-mentor">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-orange-100 flex items-center justify-center">
            <UserCheck size={18} className="text-orange-600" />
          </div>
          <div>
            <p className="text-xs font-medium text-gray-500">{IS_SCHOOL ? "Class teacher" : "Mentor (class teacher)"}</p>
            <p className="font-semibold text-gray-900">
              {loading ? "Loading…" : mentor ? mentor.name : <span className="text-amber-600">{IS_SCHOOL ? "Not set: nobody can take the daily register" : "Not set: students can't request gate passes"}</span>}
            </p>
          </div>
        </div>
        {!editing && !loading && (
          <button onClick={startEditing} className="text-sm font-medium text-orange-600 hover:text-orange-800">
            {mentor ? "Change" : say("Assign mentor")}
          </button>
        )}
      </div>

      {editing && (
        <div className="mt-4 flex flex-col sm:flex-row gap-2">
          <select
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
            disabled={!teachers}
            className="flex-1 px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-400"
          >
            <option value="">{teachers ? "Pick a teacher…" : "Loading teachers…"}</option>
            {teachesHere.length > 0 && (
              <optgroup label="Teaches this section">
                {teachesHere.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.name} ({teacher.department})</option>)}
              </optgroup>
            )}
            <optgroup label="Other teachers">
              {others.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.name} ({teacher.department})</option>)}
            </optgroup>
          </select>
          <button
            onClick={() => save(selected)}
            disabled={!selected || saving}
            className="px-4 py-2 bg-orange-600 text-white text-sm rounded-lg hover:bg-orange-700 font-medium disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save"}
          </button>
          {mentor && (
            <button
              onClick={() => { if (confirm(IS_SCHOOL ? "Remove this section's class teacher? Nobody but the office can take its register until you set another." : "Remove this section's mentor? Students won't be able to request gate passes.")) save(null); }}
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-red-600 border border-red-200 rounded-lg hover:bg-red-50 disabled:opacity-50"
            >
              Remove
            </button>
          )}
          <button onClick={() => setEditing(false)} disabled={saving} className="px-4 py-2 text-sm text-gray-500 hover:text-gray-700">
            Cancel
          </button>
        </div>
      )}
      {error && <p className="text-xs text-red-600 mt-2">{error}</p>}
    </div>
  );
}
