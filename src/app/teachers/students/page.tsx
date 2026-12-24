"use client";

import { say } from "@/shared/institution";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { useDepartments } from "@/hooks/useDepartments";

// Cycled by position, so a newly added department still gets a colour.
const ACCENTS = [
  { accent: "border-l-orange-500", icon: "bg-orange-50 text-orange-600" },
  { accent: "border-l-green-500", icon: "bg-green-50 text-green-600" },
  { accent: "border-l-amber-500", icon: "bg-amber-50 text-amber-600" },
  { accent: "border-l-purple-500", icon: "bg-purple-50 text-purple-600" },
  { accent: "border-l-rose-500", icon: "bg-rose-50 text-rose-600" },
];

export default function TeacherStudentsPage() {
  const { departments } = useDepartments();
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-gray-900">Students</h1>
        <p className="text-sm text-gray-500 mt-1">{say("Select a branch to view students")}</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" data-tour="branch-list">
        {departments.map((department, index) => {
          const { accent, icon } = ACCENTS[index % ACCENTS.length];
          return (
          <Link
            key={department.slug}
            href={`/teachers/students/${department.name.toLowerCase()}`}
            className={`rounded-xl border border-gray-200 bg-white p-5 border-l-4 ${accent} flex items-center justify-between hover:shadow-md hover:scale-[1.02] transition-all`}
          >
            <div className="flex items-center gap-4">
              <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 font-bold text-sm ${icon}`}>
                {department.name}
              </div>
              <div>
                <p className="font-semibold text-gray-900">{department.name}</p>
                <p className="text-xs text-gray-500 mt-0.5 leading-snug">{department.label}</p>
              </div>
            </div>
            <ChevronRight size={18} className="text-gray-400 shrink-0" />
          </Link>
          );
        })}
      </div>
    </div>
  );
}
