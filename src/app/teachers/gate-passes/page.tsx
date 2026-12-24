"use client";

import { say, TERMS } from "@/shared/institution";
import { useState } from "react";
import { DoorOpen, Phone } from "lucide-react";
import { useFetch } from "@/hooks/useFetch";
import { yearLabel } from "@/lib/academics";
import {
  formatLeaveTime,
  formatPassDate,
  GATE_PASS_NOTE_MAX_LENGTH,
  GATE_PASS_STATUS_LABEL,
  GATE_PASS_STATUS_STYLE,
  GatePassReviewItem,
} from "@/lib/gatePass";

interface MentorData {
  sections: { branch: string; year: number; section: string }[];
  passes: GatePassReviewItem[];
  pendingCount: number;
}

type Tab = "pending" | "history";

function RequestCard({ pass, onDecided }: { pass: GatePassReviewItem; onDecided: () => void }) {
  const [parentConfirmed, setParentConfirmed] = useState(false);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState<"" | "approve" | "reject">("");
  const [error, setError] = useState("");

  async function decide(action: "approve" | "reject") {
    if (action === "reject" && note.trim().length < 3) {
      setError("Write a short reason for the student before rejecting.");
      return;
    }
    setSaving(action);
    setError("");
    try {
      const response = await fetch(`/api/teachers/gate-passes/${pass._id}/decision`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, parentConfirmed, note }),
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
    <div className="rounded-xl border border-gray-200 bg-white p-5">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="font-semibold text-gray-900">{pass.studentName}</p>
            <span className="text-xs font-mono text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded">{pass.rollNo}</span>
          </div>
          <p className="text-xs text-gray-500 mt-0.5">
            {pass.branch} · {yearLabel(pass.year)} · {pass.section}
          </p>
        </div>
        <div className="text-right">
          <p className="text-sm font-semibold text-orange-700">{formatPassDate(pass.date)} · {formatLeaveTime(pass.leaveTime)}</p>
          <p className="text-[11px] text-gray-400">
            {pass.approvedThisMonth} approved pass{pass.approvedThisMonth !== 1 ? "es" : ""} this month
          </p>
        </div>
      </div>

      <p className="text-sm text-gray-700 mt-3 bg-gray-50 rounded-lg px-3 py-2">{pass.reason}</p>

      <div className="mt-3">
        <p className="text-xs font-medium text-gray-600 mb-1.5">Call to confirm</p>
        {pass.contacts.length === 0 ? (
          <p className="text-xs text-gray-400">No parent or guardian phone number on file. Ask the office.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {pass.contacts.map((contact) => (
              <a
                key={contact.phone}
                href={`tel:${contact.phone}`}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-orange-700 bg-orange-50 hover:bg-orange-100 border border-orange-200 rounded-lg px-2.5 py-1.5"
              >
                <Phone size={12} />
                {contact.label}{contact.name ? ` (${contact.name})` : ""}: {contact.phone}
              </a>
            ))}
          </div>
        )}
      </div>

      <label className="flex items-center gap-2 mt-4 text-sm text-gray-800 cursor-pointer select-none">
        <input
          type="checkbox"
          checked={parentConfirmed}
          onChange={(e) => setParentConfirmed(e.target.checked)}
          className="w-4 h-4 accent-orange-600"
        />
        I&apos;ve spoken to the parent/guardian and they agree
      </label>

      <input
        type="text"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={GATE_PASS_NOTE_MAX_LENGTH}
        placeholder="Note (optional to approve, needed to reject)"
        className="w-full mt-3 px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-400"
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
          disabled={!parentConfirmed || saving !== ""}
          title={parentConfirmed ? undefined : "Tick the box once you've spoken to the parent"}
          className="px-4 py-2 text-sm font-medium text-white bg-orange-600 rounded-lg hover:bg-orange-700 disabled:opacity-50"
        >
          {saving === "approve" ? "Approving…" : "Approve"}
        </button>
      </div>
    </div>
  );
}

export default function TeacherGatePassesPage() {
  const [tab, setTab] = useState<Tab>("pending");
  const { data, loading, error, refetch } = useFetch<MentorData>(`/api/teachers/gate-passes?view=${tab}`, {
    sections: [],
    passes: [],
    pendingCount: 0,
  });

  const notMentor = !loading && !error && data.sections.length === 0;

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-orange-600 flex items-center justify-center">
          <DoorOpen size={20} className="text-white" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-gray-900">Gate Passes</h1>
          <p className="text-sm text-gray-500">
            {data.sections.length > 0
              ? `Requests from ${data.sections.map((s) => `${s.branch} ${yearLabel(s.year)} ${s.section}`).join(", ")}`
              : say("Requests from students in the sections you mentor")}
          </p>
        </div>
      </div>

      {notMentor ? (
        <p className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-500">
          You aren&apos;t the mentor of any section yet. The admin sets this on each section&apos;s page.
        </p>
      ) : (
        <>
          <div className="flex gap-2" data-tour="gate-pass-tabs">
            {(["pending", "history"] as Tab[]).map((value) => (
              <button
                key={value}
                onClick={() => setTab(value)}
                className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
                  tab === value ? "bg-orange-600 text-white" : "bg-white border border-gray-200 text-gray-600 hover:bg-gray-50"
                }`}
              >
                {value === "pending" ? "Waiting for you" : "History"}
                {value === "pending" && data.pendingCount > 0 && (
                  <span className={`ml-2 text-[11px] px-1.5 py-0.5 rounded-full ${tab === value ? "bg-white/25" : "bg-orange-100 text-orange-700"}`}>
                    {data.pendingCount}
                  </span>
                )}
              </button>
            ))}
          </div>

          <div data-tour="gate-pass-requests">
            {loading ? (
              <div className="h-32 rounded-xl bg-gray-100 animate-pulse" />
            ) : error ? (
              <p className="rounded-xl border border-gray-200 bg-white p-6 text-center text-sm text-gray-500">Could not load requests.</p>
            ) : data.passes.length === 0 ? (
              <p className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-400">
                {tab === "pending" ? "No requests waiting for you." : "Nothing here yet."}
              </p>
            ) : tab === "pending" ? (
              <div className="space-y-3">
                {data.passes.map((pass) => <RequestCard key={pass._id} pass={pass} onDecided={refetch} />)}
              </div>
            ) : (
              <div className="rounded-xl border border-gray-200 bg-white divide-y divide-gray-100">
                {data.passes.map((pass) => (
                  <div key={pass._id} className="px-5 py-3.5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm text-gray-900">
                        <span className="font-semibold">{pass.studentName}</span>
                        <span className="ml-2 text-xs font-mono text-gray-500">{pass.rollNo}</span>
                      </p>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {formatPassDate(pass.date)} · {formatLeaveTime(pass.leaveTime)}{pass.reason ? ` · ${pass.reason}` : ""}
                      </p>
                      {pass.mentorDecision?.note && <p className="text-xs text-gray-400 mt-0.5">{TERMS.mentor} note: {pass.mentorDecision.note}</p>}
                    </div>
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${GATE_PASS_STATUS_STYLE[pass.status]}`}>
                      {GATE_PASS_STATUS_LABEL[pass.status]}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
