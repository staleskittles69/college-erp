"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import Breadcrumb from "@/components/shared/Breadcrumb";
import MarksPanel from "@/components/admin/FeaturePanels/MarksPanel";
import AttendancePanel from "@/components/admin/FeaturePanels/AttendancePanel";
import StudentDetailsPanel from "@/components/admin/FeaturePanels/StudentDetailsPanel";
import { ParentsPanel } from "@/components/admin/FeaturePanels/ParentsPanel";
import GatePassHistoryPanel from "@/components/admin/FeaturePanels/GatePassHistoryPanel";
import { User } from "lucide-react";
import { useFetch } from "@/hooks/useFetch";
import { TERMS } from "@/shared/institution";
import { useModules } from "@/contexts/ModulesContext";
import type { ModuleId } from "@/shared/modules";

/** Tabs with a `module` only show while it is switched on. */
const TABS: { id: string; label: string; module?: ModuleId }[] = [
  { id: "marks", label: "Marks", module: "tests" },
  { id: "attendance", label: "Attendance" },
  { id: "details", label: "Details" },
  { id: "gate-passes", label: "Gate Passes", module: "gatePasses" },
  { id: "parents", label: "Parents", module: "parents" },
];

interface StudentData {
  _id: string;
  name: string;
  rollNo: string;
  branch: string;
  semester: number;
  section: string;
  email?: string;
}

function fmt(slug: string) {
  return slug.split("-").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
}

export default function StudentDetailPage() {
  const params = useParams<{ branch: string; year: string; section: string; studentId: string }>();
  const { branch, year, section, studentId } = params;
  const { moduleEnabled } = useModules();
  const tabs = useMemo(() => TABS.filter((tab) => !tab.module || moduleEnabled(tab.module)), [moduleEnabled]);

  const branchLabel = branch.toUpperCase();
  const yearLabel = fmt(year);
  const sectionLabel = fmt(section);
  const context = `${branchLabel} · ${yearLabel} · ${sectionLabel}`;

  const { data: student, loading } = useFetch<StudentData | null>(`/api/students/${studentId}`, null);
  const [activeTab, setActiveTab] = useState(tabs[0].id);

  // Links can open a specific tab with ?tab=…, e.g. "View history" on the Gate Passes page.
  useEffect(() => {
    const tab = new URLSearchParams(window.location.search).get("tab");
    if (tabs.some((t) => t.id === tab)) setActiveTab(tab as string);
  }, [tabs]);


  return (
    <div className="max-w-6xl mx-auto">
      <Breadcrumb
        items={[
          { label: TERMS.branches, href: "/admin/branches" },
          { label: branchLabel, href: `/admin/${branch}` },
          { label: yearLabel, href: `/admin/${branch}/${year}` },
          { label: sectionLabel, href: `/admin/${branch}/${year}/${section}` },
          { label: loading ? "..." : (student?.name ?? "Student") },
        ]}
      />

      {/* Student Info Card */}
      <div className="bg-white rounded-xl border border-gray-200 p-6 mb-6" data-tour="student-info">
        <div className="flex items-start gap-5">
          <div className="w-16 h-16 bg-orange-100 rounded-full flex items-center justify-center flex-shrink-0">
            <User size={28} className="text-orange-600" />
          </div>
          <div className="flex-1 min-w-0">
            {loading ? (
              <div className="space-y-2 animate-pulse">
                <div className="h-6 bg-gray-100 rounded w-48" />
                <div className="h-4 bg-gray-100 rounded w-64" />
              </div>
            ) : student ? (
              <>
                <h1 className="text-xl font-bold text-gray-900">{student.name}</h1>
                <p className="text-sm text-gray-500 mt-0.5">
                  Roll No: <span className="font-mono text-gray-700">{student.rollNo}</span>
                  <span className="mx-2 text-gray-300">·</span>
                  {context}
                </p>
              </>
            ) : (
              <p className="text-sm text-gray-500">Student not found</p>
            )}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 mb-5 bg-white rounded-xl border border-gray-200 p-1.5" data-tour="student-tabs">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex-1 py-2 text-sm font-medium rounded-lg transition-colors ${
              activeTab === tab.id
                ? "bg-orange-600 text-white"
                : "text-gray-600 hover:text-gray-800 hover:bg-gray-100"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div>
        {activeTab === "marks" && <MarksPanel studentId={studentId} context={context} branch={student?.branch} />}
        {activeTab === "attendance" && <AttendancePanel studentId={studentId} context={context} branch={student?.branch} />}
        {activeTab === "details" && <StudentDetailsPanel studentId={studentId} context={context} />}
        {activeTab === "parents" && <ParentsPanel studentId={studentId} studentName={student?.name ?? "this student"} />}
        {activeTab === "gate-passes" && <GatePassHistoryPanel studentId={studentId} context={context} />}
      </div>

      <div className="mt-6">
        <Link
          href={`/admin/${branch}/${year}/${section}`}
          className="text-sm text-gray-500 hover:text-orange-600 transition-colors"
        >
          ← Back to {sectionLabel} students
        </Link>
      </div>
    </div>
  );
}
