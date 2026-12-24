"use client";

import { say, TERMS } from "@/shared/institution";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CheckCircle2, DoorOpen, Phone, Search, User } from "lucide-react";
import Breadcrumb from "@/components/shared/Breadcrumb";
import { studentDetailUrl, yearLabel } from "@/lib/academics";
import { formatLeaveTime, formatPassDate, GATE_PASS_NOTE_MAX_LENGTH, GatePassReviewItem } from "@/lib/gatePass";
import type { StudentSummary } from "@/shared/types";

type StudentResult = StudentSummary;

interface ListData {
  waitingCount: number;
  mentorCount: number;
  passes: GatePassReviewItem[];
}

type Tab = "waiting" | "mentor" | "today" | "emergency";

function formatStamp(value: string) {
  return new Date(value).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

// One request waiting for a decision. While it's still with the mentor, approving skips them.
function DecisionCard({ pass, skipsMentor, onDecided }: { pass: GatePassReviewItem; skipsMentor: boolean; onDecided: () => void }) {
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState<"" | "approve" | "reject">("");
  const [error, setError] = useState("");

  async function decide(action: "approve" | "reject") {
    if (action === "reject" && note.trim().length < 3) {
      setError("Write a short reason for the student before rejecting.");
      return;
    }
    if (action === "approve" && skipsMentor && !confirm(`Approve without waiting for ${pass.mentorName ?? say("the mentor")}?`)) return;
    setSaving(action);
    setError("");
    try {
      const response = await fetch(`/api/admin/gate-passes/${pass._id}/decision`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, note }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        setError(result.error ?? "Something went wrong.");
        return;
      }
      onDecided();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSaving("");
    }
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="font-semibold text-gray-900">{pass.studentName}</p>
            <span className="text-xs font-mono text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded">{pass.rollNo}</span>
          </div>
          <p className="text-xs text-gray-500 mt-0.5">{pass.branch} · {yearLabel(pass.year)} · {pass.section}</p>
        </div>
        <div className="text-right">
          <p className="text-sm font-semibold text-orange-700">{formatPassDate(pass.date)} · {formatLeaveTime(pass.leaveTime)}</p>
          <p className="text-[11px] text-gray-400">
            {pass.approvedThisMonth} approved pass{pass.approvedThisMonth !== 1 ? "es" : ""} this month
          </p>
        </div>
      </div>

      <p className="text-sm text-gray-700 mt-3 bg-gray-50 rounded-lg px-3 py-2">{pass.reason}</p>

      {pass.mentorDecision?.approved ? (
        <p className="flex items-start gap-1.5 text-xs text-emerald-700 mt-3">
          <CheckCircle2 size={14} className="mt-px shrink-0" />
          <span>
            Approved by mentor {pass.mentorDecision.name} · {formatStamp(pass.mentorDecision.at)}
            {pass.mentorDecision.parentConfirmed && " · parent confirmed"}
            {pass.mentorDecision.note && <span className="block text-gray-600">&ldquo;{pass.mentorDecision.note}&rdquo;</span>}
          </span>
        </p>
      ) : (
        <p className="text-xs text-amber-700 mt-3">{say("Waiting for mentor")} {pass.mentorName ?? ""}. The parent hasn&apos;t been called yet.</p>
      )}

      {pass.contacts.length > 0 && (
        <div className="flex flex-wrap gap-2 mt-3">
          {pass.contacts.map((contact) => (
            <a
              key={contact.phone}
              href={`tel:${contact.phone}`}
              className="inline-flex items-center gap-1.5 text-xs text-gray-600 bg-gray-50 hover:bg-gray-100 border border-gray-200 rounded-lg px-2.5 py-1.5"
            >
              <Phone size={12} />
              {contact.label}: {contact.phone}
            </a>
          ))}
        </div>
      )}

      <input
        type="text"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={GATE_PASS_NOTE_MAX_LENGTH}
        placeholder="Note (optional to approve, needed to reject)"
        className="w-full mt-4 px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-400"
      />
      {error && <p className="text-xs text-red-600 mt-2">{error}</p>}
      <div className="flex justify-end gap-2 mt-3">
        <button
          onClick={() => decide("reject")}
          disabled={saving !== ""}
          className="px-4 py-2 text-sm font-medium text-red-600 border border-red-200 rounded-lg hover:bg-red-50 disabled:opacity-50"
        >
          {saving === "reject" ? "Rejecting…" : "Reject"}
        </button>
        <button
          onClick={() => decide("approve")}
          disabled={saving !== ""}
          className="px-4 py-2 text-sm font-medium text-white bg-orange-600 rounded-lg hover:bg-orange-700 disabled:opacity-50"
        >
          {saving === "approve" ? "Approving…" : skipsMentor ? "Approve anyway" : "Approve"}
        </button>
      </div>
    </div>
  );
}

// Emergency: issue a pass for right now, without the student asking or the mentor step.
function EmergencyPass({ onIssued }: { onIssued: () => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<StudentResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Keyed by the student's id, so each search result keeps its own reason, error and confirmation.
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [issued, setIssued] = useState<Record<string, { leaveTime: string; total: number }>>({});
  const [issuingId, setIssuingId] = useState("");

  const runSearch = useCallback((searchQuery: string) => {
    if (!searchQuery.trim()) {
      setResults([]);
      setHasSearched(false);
      setSearching(false);
      return;
    }
    setSearching(true);
    fetch(`/api/students?search=${encodeURIComponent(searchQuery.trim())}`, { credentials: "include" })
      .then((response) => (response.ok ? response.json() : []))
      .then((data: StudentResult[]) => setResults(data))
      .catch(() => setResults([]))
      .finally(() => {
        setSearching(false);
        setHasSearched(true);
      });
  }, []);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => runSearch(query), 300);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [query, runSearch]);

  async function issue(student: StudentResult) {
    setIssuingId(student._id);
    setErrors((prev) => ({ ...prev, [student._id]: "" }));
    try {
      const response = await fetch("/api/admin/gate-passes", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentId: student._id, reason: reasons[student._id] ?? "" }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        setErrors((prev) => ({ ...prev, [student._id]: result.error ?? "Something went wrong." }));
        return;
      }
      setIssued((prev) => ({ ...prev, [student._id]: { leaveTime: result.pass.leaveTime, total: result.total } }));
      setReasons((prev) => ({ ...prev, [student._id]: "" }));
      onIssued();
    } catch {
      setErrors((prev) => ({ ...prev, [student._id]: "Network error. Please try again." }));
    } finally {
      setIssuingId("");
    }
  }

  return (
    <div className="space-y-3">
      <div className="bg-white rounded-xl border border-gray-200 p-6" data-tour="permission-search">
        <h3 className="font-semibold text-gray-800 mb-1">Emergency pass</h3>
        <p className="text-sm text-gray-500 mb-4">
          For when there&apos;s no time for the normal request (e.g. a sick student, a parent at the gate). The pass is
          approved straight away for right now, and the student sees it with its QR on their phone.
        </p>
        <div className="relative max-w-md">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Roll number or name, e.g. 25CSE00601"
            className="w-full pl-9 pr-4 py-2.5 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-400"
          />
        </div>
      </div>

      {query.trim() && (
        searching ? (
          <div className="bg-white rounded-xl border border-gray-200 p-8 text-center text-sm text-gray-400">Searching…</div>
        ) : hasSearched && results.length === 0 ? (
          <div className="bg-white rounded-xl border border-gray-200 p-8 text-center text-sm text-gray-400">
            No students match &quot;{query}&quot;.
          </div>
        ) : (
          results.map((student) => {
            const done = issued[student._id];
            const error = errors[student._id];
            const issuing = issuingId === student._id;
            return (
              <div key={student._id} className="bg-white rounded-xl border border-gray-200 p-5">
                <div className="flex items-start gap-4">
                  <div className="w-11 h-11 bg-orange-100 rounded-full flex items-center justify-center flex-shrink-0">
                    <User size={18} className="text-orange-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-semibold text-gray-900">{student.name}</p>
                      <span className="text-xs font-mono text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded">{student.rollNo}</span>
                    </div>
                    <div className="flex items-center gap-2 mt-2 flex-wrap text-xs">
                      <span className="px-2 py-0.5 rounded bg-orange-50 text-orange-700 font-medium">{student.branch}</span>
                      <span className="px-2 py-0.5 rounded bg-purple-50 text-purple-700 font-medium">{yearLabel(student.year)}</span>
                      <span className="px-2 py-0.5 rounded bg-gray-100 text-gray-600 font-medium">{student.section}</span>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2 mt-4">
                      <input
                        type="text"
                        value={reasons[student._id] ?? ""}
                        onChange={(e) => setReasons((prev) => ({ ...prev, [student._id]: e.target.value }))}
                        onKeyDown={(e) => { if (e.key === "Enter" && !issuing) issue(student); }}
                        maxLength={300}
                        placeholder="Reason (optional)"
                        className="flex-1 px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-400"
                      />
                      <button
                        onClick={() => issue(student)}
                        disabled={issuing}
                        className="px-4 py-2 bg-orange-600 text-white text-sm rounded-lg hover:bg-orange-700 transition-colors font-medium disabled:opacity-50 whitespace-nowrap"
                      >
                        {issuing ? "Issuing..." : "Issue pass now"}
                      </button>
                    </div>

                    {error && <p className="text-xs text-red-600 mt-2">{error}</p>}
                    {done && (
                      <p className="flex items-center gap-1.5 text-sm text-emerald-700 mt-2">
                        <CheckCircle2 size={15} />
                        Issued for {formatLeaveTime(done.leaveTime)} · {done.total} approved pass{done.total !== 1 ? "es" : ""} in total
                      </p>
                    )}
                    <Link
                      href={`${studentDetailUrl(student)}?tab=gate-passes`}
                      className="inline-block text-xs text-gray-500 hover:text-orange-600 mt-2"
                    >
                      View history →
                    </Link>
                  </div>
                </div>
              </div>
            );
          })
        )
      )}
    </div>
  );
}

export default function AdminGatePassesPage() {
  const [tab, setTab] = useState<Tab>("waiting");
  const [data, setData] = useState<ListData>({ waitingCount: 0, mentorCount: 0, passes: [] });
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [deletingId, setDeletingId] = useState("");

  const listView = tab === "emergency" ? "today" : tab;

  const load = useCallback(() => {
    setLoading(true);
    setListError("");
    fetch(`/api/admin/gate-passes?view=${listView}`, { credentials: "include" })
      .then((response) => (response.ok ? response.json() : Promise.reject()))
      .then((result: ListData) => setData(result))
      .catch(() => setListError("Could not load gate passes."))
      .finally(() => setLoading(false));
  }, [listView]);

  useEffect(() => { load(); }, [load]);

  async function remove(pass: GatePassReviewItem) {
    if (!confirm(`Remove the gate pass for ${pass.studentName} at ${formatLeaveTime(pass.leaveTime)}?`)) return;
    setDeletingId(pass._id);
    try {
      const response = await fetch(`/api/admin/gate-passes/${pass._id}`, { method: "DELETE", credentials: "include" });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        setListError(result.error ?? "Could not remove this pass.");
        return;
      }
      load();
    } catch {
      setListError("Network error. Please try again.");
    } finally {
      setDeletingId("");
    }
  }

  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: "waiting", label: "Waiting for you", count: data.waitingCount },
    { id: "mentor", label: say("Waiting for mentor"), count: data.mentorCount },
    { id: "today", label: "Today's passes" },
    { id: "emergency", label: "Emergency pass" },
  ];

  return (
    <div className="max-w-3xl mx-auto">
      <Breadcrumb items={[{ label: "Gate Passes" }]} />
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Gate Passes</h1>
        <p className="text-sm text-gray-500 mt-1">
          {say("Students ask to leave campus, their mentor calls the parent and approves, then you give the final approval.")}
        </p>
      </div>

      <div className="flex flex-wrap gap-2 mb-4" data-tour="gate-pass-tabs">
        {tabs.map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id)}
            className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
              tab === item.id ? "bg-orange-600 text-white" : "bg-white border border-gray-200 text-gray-600 hover:bg-gray-50"
            }`}
          >
            {item.label}
            {item.count ? (
              <span className={`ml-2 text-[11px] px-1.5 py-0.5 rounded-full ${tab === item.id ? "bg-white/25" : "bg-orange-100 text-orange-700"}`}>
                {item.count}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {listError && <p className="text-xs text-red-600 mb-3">{listError}</p>}

      {tab === "emergency" ? (
        <EmergencyPass onIssued={load} />
      ) : loading ? (
        <div className="h-32 rounded-xl bg-gray-100 animate-pulse" />
      ) : tab === "today" ? (
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden" data-tour="gate-passes-today">
          {data.passes.length === 0 ? (
            <div className="p-10 flex flex-col items-center justify-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-gray-100 flex items-center justify-center">
                <DoorOpen size={22} className="text-gray-400" />
              </div>
              <p className="text-sm font-medium text-gray-500">No approved passes for today</p>
            </div>
          ) : (
            <ul className="divide-y divide-gray-100">
              {data.passes.map((pass) => (
                <li key={pass._id} className="px-6 py-3.5 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm text-gray-900">
                      <span className="font-semibold">{formatLeaveTime(pass.leaveTime)}</span>
                      <span className="mx-2 text-gray-300">·</span>
                      {pass.studentName}
                      <span className="ml-2 text-xs font-mono text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded">{pass.rollNo}</span>
                    </p>
                    <p className="text-xs text-gray-500 mt-1">
                      {pass.reason ? `${pass.reason} · ` : ""}
                      {pass.source === "admin_direct"
                        ? `Emergency pass by ${pass.adminDecision?.name ?? "Admin"}`
                        : `${TERMS.mentor} ${pass.mentorDecision?.name ?? "skipped"} → ${pass.adminDecision?.name ?? "Admin"}`}
                    </p>
                  </div>
                  <button
                    onClick={() => remove(pass)}
                    disabled={deletingId === pass._id}
                    className="text-red-500 hover:text-red-700 text-xs font-medium disabled:opacity-50 flex-shrink-0"
                  >
                    {deletingId === pass._id ? "Removing..." : "Delete"}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : data.passes.length === 0 ? (
        <div className="bg-white rounded-xl border border-dashed border-gray-300 p-10 text-center text-sm text-gray-400" data-tour="gate-pass-requests">
          {tab === "waiting" ? "Nothing waiting for your approval." : say("No requests waiting for a mentor.")}
        </div>
      ) : (
        <div className="space-y-3" data-tour="gate-pass-requests">
          {data.passes.map((pass) => (
            <DecisionCard key={pass._id} pass={pass} skipsMentor={tab === "mentor"} onDecided={load} />
          ))}
        </div>
      )}
    </div>
  );
}
