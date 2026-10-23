"use client";

import { useEffect, useState } from "react";
import {
  formatLeaveTime,
  formatPassDate,
  GATE_PASS_STATUS_LABEL,
  GATE_PASS_STATUS_STYLE,
  GatePassItem,
} from "@/lib/gatePass";

interface GatePassHistoryPanelProps {
  studentId?: string;
  context?: string;
}

function approvedBy(pass: GatePassItem) {
  if (pass.source === "admin_direct") return `Emergency · ${pass.adminDecision?.name ?? "Admin"}`;
  const names = [pass.mentorDecision?.name, pass.adminDecision?.name].filter(Boolean);
  return names.length > 0 ? names.join(" → ") : "—";
}

// This student's gate pass history: every request, who decided it, and an admin Delete for mistakes.
export default function GatePassHistoryPanel({ studentId = "", context }: GatePassHistoryPanelProps) {
  const [passes, setPasses] = useState<GatePassItem[]>([]);
  const [counts, setCounts] = useState({ total: 0, thisMonth: 0 });
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState("");
  const [error, setError] = useState("");

  function loadPasses() {
    if (!studentId) { setLoading(false); return; }
    setLoading(true);
    fetch(`/api/admin/gate-passes?studentId=${studentId}`, { credentials: "include" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { total: number; thisMonth: number; passes: GatePassItem[] } | null) => {
        setPasses(data?.passes ?? []);
        setCounts({ total: data?.total ?? 0, thisMonth: data?.thisMonth ?? 0 });
      })
      .catch(() => setPasses([]))
      .finally(() => setLoading(false));
  }

  useEffect(() => { loadPasses(); }, [studentId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleDelete(pass: GatePassItem) {
    if (!confirm(`Remove the gate pass for ${formatPassDate(pass.date)}, ${formatLeaveTime(pass.leaveTime)}?`)) return;
    setDeletingId(pass._id);
    setError("");
    try {
      const response = await fetch(`/api/admin/gate-passes/${pass._id}`, { method: "DELETE", credentials: "include" });
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        setError(errorData.error ?? "Failed to remove entry");
        return;
      }
      loadPasses();
    } catch {
      setError("Network error");
    } finally {
      setDeletingId("");
    }
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
      <div className="px-6 py-4 border-b border-gray-100">
        <h3 className="font-semibold text-gray-800">Gate Passes</h3>
        {context && <p className="text-xs text-gray-500 mt-0.5">{context}</p>}
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 gap-4 px-6 py-4 border-b border-gray-100">
        {[
          { label: "Approved passes", value: counts.total, color: "text-orange-600 bg-orange-50" },
          { label: "This month", value: counts.thisMonth, color: "text-purple-600 bg-purple-50" },
        ].map((stat) => (
          <div key={stat.label} className={`rounded-lg px-4 py-3 ${stat.color}`}>
            <p className="text-xl font-bold">{loading ? "–" : stat.value}</p>
            <p className="text-xs font-medium mt-0.5 opacity-80">{stat.label}</p>
          </div>
        ))}
      </div>

      {error && <p className="px-6 pt-3 text-xs text-red-600">{error}</p>}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-100">
              <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">When</th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Reason</th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Status</th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Approved by</th>
              <th className="px-6 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading ? (
              <tr><td colSpan={5} className="px-6 py-8 text-center text-sm text-gray-400">Loading...</td></tr>
            ) : passes.length === 0 ? (
              <tr><td colSpan={5} className="px-6 py-8 text-center text-sm text-gray-400">No gate passes yet.</td></tr>
            ) : (
              passes.map((pass) => (
                <tr key={pass._id} className="hover:bg-gray-50 transition-colors">
                  <td className="px-6 py-3.5 font-medium text-gray-800 whitespace-nowrap">
                    {formatPassDate(pass.date)}, {formatLeaveTime(pass.leaveTime)}
                  </td>
                  <td className="px-6 py-3.5 text-gray-700">{pass.reason || <span className="text-gray-400">—</span>}</td>
                  <td className="px-6 py-3.5">
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap ${GATE_PASS_STATUS_STYLE[pass.status]}`}>
                      {GATE_PASS_STATUS_LABEL[pass.status]}
                    </span>
                  </td>
                  <td className="px-6 py-3.5 text-gray-500">{approvedBy(pass)}</td>
                  <td className="px-6 py-3.5 text-right">
                    <button
                      onClick={() => handleDelete(pass)}
                      disabled={deletingId === pass._id}
                      className="text-red-500 hover:text-red-700 text-xs font-medium disabled:opacity-50"
                    >
                      {deletingId === pass._id ? "Removing..." : "Delete"}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
