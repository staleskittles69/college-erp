"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { studentDetailUrl } from "@/lib/academics";
import type { StudentSummary } from "@/shared/types";

// The admin top bar's "find any student" box: type a name or roll number, pick a result (or press
// Enter for the first) to open that student's page.
export function AdminStudentSearch() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<StudentSummary[]>([]);
  // The query `results` belong to. Enter only opens a result when it matches what's typed now.
  const [resultsQuery, setResultsQuery] = useState("");
  const latestQueryRef = useRef("");
  const [showDropdown, setShowDropdown] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchResults = useCallback((searchQuery: string) => {
    if (!searchQuery.trim()) {
      setResults([]);
      setResultsQuery(searchQuery);
      return;
    }
    // Responses can arrive out of order; only keep the one for the latest query.
    const keepIfLatest = (data: StudentSummary[]) => {
      if (latestQueryRef.current !== searchQuery) return;
      setResults(data);
      setResultsQuery(searchQuery);
    };
    fetch(`/api/students?search=${encodeURIComponent(searchQuery)}`, { credentials: "include" })
      .then((response) => (response.ok ? response.json() : []))
      .then(keepIfLatest)
      .catch(() => keepIfLatest([]));
  }, []);

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const searchQuery = e.target.value;
    setQuery(searchQuery);
    latestQueryRef.current = searchQuery;
    setShowDropdown(true);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => fetchResults(searchQuery), 300);
  }

  function handleSelect(student: StudentSummary) {
    setQuery("");
    setResults([]);
    setShowDropdown(false);
    router.push(studentDetailUrl(student));
  }

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) setShowDropdown(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div className="flex-1 max-w-sm relative" ref={wrapperRef}>
      <div className="relative">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input
          type="text"
          value={query}
          onChange={handleChange}
          onFocus={() => setShowDropdown(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && resultsQuery === query && results.length > 0) handleSelect(results[0]);
          }}
          placeholder="Search by name or roll no..."
          className="w-full pl-9 pr-4 py-2 text-sm bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-400 transition"
        />
      </div>

      {showDropdown && results.length > 0 && (
        <div className="absolute top-full mt-1 left-0 right-0 bg-white border border-gray-200 rounded-lg shadow-lg z-50 overflow-hidden">
          {results.map((student) => (
            <button
              key={student._id}
              onClick={() => handleSelect(student)}
              className="w-full px-4 py-3 text-left hover:bg-gray-50 transition-colors border-b border-gray-100 last:border-0"
            >
              <p className="text-sm font-medium text-gray-800">{student.name}</p>
              <p className="text-xs text-gray-400 mt-0.5">
                {student.rollNo} · {student.branch} · {student.section}
              </p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
