"use client";

import { say, TERMS } from "@/shared/institution";
import { useState } from "react";
import { AlertTriangle, Check, DoorOpen, QrCode, X } from "lucide-react";
import { useFetch } from "@/hooks/useFetch";
import { localDateISO } from "@/lib/utils";
import {
  addDays,
  formatLeaveTime,
  formatPassDate,
  GATE_PASS_MAX_DAYS_AHEAD,
  GATE_PASS_REASON_MAX_LENGTH,
  GATE_PASS_STATUS_LABEL,
  GATE_PASS_STATUS_STYLE,
  GatePassItem,
} from "@/lib/gatePass";
import GatePassView from "@/components/student/GatePassView";

interface GatePassData {
  mentor: { name: string } | null;
  passes: GatePassItem[];
}

const OPEN = ["pending_mentor", "pending_admin", "approved"];

// Sent → Mentor → Admin, with each step ticked, crossed or waiting.
function Progress({ pass }: { pass: GatePassItem }) {
  if (pass.source === "admin_direct") {
    return <p className="text-xs text-gray-500 mt-2">Emergency pass issued by {pass.adminDecision?.name ?? "the admin"}</p>;
  }
  const mentorDone = pass.mentorDecision?.approved || pass.adminDecision?.skippedMentor;
  const mentorRejected = pass.mentorDecision && !pass.mentorDecision.approved;
  const adminDone = pass.adminDecision?.approved;
  const adminRejected = pass.adminDecision && !pass.adminDecision.approved;
  const steps = [
    { label: "Sent", state: "done" },
    { label: pass.mentorName ? `${TERMS.mentor} (${pass.mentorName})` : TERMS.mentor, state: mentorRejected ? "rejected" : mentorDone ? "done" : "waiting" },
    { label: "Admin", state: adminRejected ? "rejected" : adminDone ? "done" : "waiting" },
  ];
  return (
    <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-3">
      {steps.map((step, index) => (
        <li key={step.label} className="flex items-center gap-2 text-xs">
          {index > 0 && <span className="w-4 h-px bg-gray-300" />}
          <span
            className={`w-5 h-5 rounded-full flex items-center justify-center ${
              step.state === "done" ? "bg-emerald-500 text-white" : step.state === "rejected" ? "bg-red-500 text-white" : "bg-gray-200 text-gray-400"
            }`}
          >
            {step.state === "done" ? <Check size={12} /> : step.state === "rejected" ? <X size={12} /> : <span className="w-1.5 h-1.5 rounded-full bg-gray-400" />}
          </span>
          <span className={step.state === "waiting" ? "text-gray-400" : "text-gray-700"}>{step.label}</span>
        </li>
      ))}
    </ol>
  );
}

export default function StudentGatePassPage() {
  const { data, loading, error, refetch } = useFetch<GatePassData>("/api/gate-passes", { mentor: null, passes: [] });

  const today = localDateISO();
  const [date, setDate] = useState(today);
  const [leaveTime, setLeaveTime] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [sent, setSent] = useState(false);
  const [cancellingId, setCancellingId] = useState("");
  const [showing, setShowing] = useState<GatePassItem | null>(null);

  const noMentor = !loading && !error && !data.mentor;
  const readyPasses = data.passes.filter((pass) => pass.status === "approved");

  async function handleSubmit() {
    if (!date || !leaveTime || !reason.trim()) {
      setFormError("Date, time and a reason are all needed.");
      return;
    }
    setSaving(true);
    setFormError("");
    setSent(false);
    try {
      const response = await fetch("/api/gate-passes", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date, leaveTime, reason }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        setFormError(result.error ?? "Could not send the request.");
        return;
      }
      setLeaveTime("");
      setReason("");
      setSent(true);
      refetch();
    } catch {
      setFormError("Network error. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function handleCancel(pass: GatePassItem) {
    if (!confirm(`Cancel your gate pass request for ${formatPassDate(pass.date)}?`)) return;
    setCancellingId(pass._id);
    try {
      const response = await fetch(`/api/gate-passes/${pass._id}/cancel`, { method: "POST", credentials: "include" });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        alert(result.error ?? "Could not cancel the request.");
      }
      refetch();
    } catch {
      alert("Network error. Please try again.");
    } finally {
      setCancellingId("");
    }
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-orange-600 flex items-center justify-center">
          <DoorOpen size={20} className="text-white" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-gray-900">Gate Pass</h1>
          <p className="text-sm text-gray-500">{say("Ask to leave campus. Your mentor calls your parent, then the admin approves.")}</p>
        </div>
      </div>

      {/* Approved passes ready to show at the gate */}
      {readyPasses.map((pass) => (
        <button
          key={pass._id}
          onClick={() => setShowing(pass)}
          className="w-full text-left rounded-xl bg-gradient-to-br from-emerald-600 to-emerald-500 text-white p-5 flex items-center justify-between gap-4 shadow-sm hover:shadow-md transition-shadow"
          data-tour="gate-pass-ready"
        >
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider opacity-90">Approved</p>
            <p className="text-lg font-bold">{formatPassDate(pass.date)} · {formatLeaveTime(pass.leaveTime)}</p>
            <p className="text-sm opacity-90">Tap to show your pass at the gate</p>
          </div>
          <QrCode size={40} className="shrink-0" />
        </button>
      ))}

      {/* Request form */}
      <div className="rounded-xl border border-gray-200 bg-white p-5 space-y-4" data-tour="gate-pass-form">
        <div>
          <h2 className="text-sm font-semibold text-gray-800">Request a gate pass</h2>
          {data.mentor && <p className="text-xs text-gray-500 mt-0.5">{say("Goes to your mentor")}, {data.mentor.name}.</p>}
        </div>

        {noMentor && (
          <div className="flex items-start gap-2 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2.5 text-sm text-amber-800">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            Your section doesn&apos;t have a mentor yet. Please contact the office.
          </div>
        )}

        <fieldset disabled={noMentor || loading} className="space-y-4 disabled:opacity-60">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Date <span className="text-red-400">*</span></label>
              <input
                type="date"
                min={today}
                max={addDays(today, GATE_PASS_MAX_DAYS_AHEAD)}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Leaving at <span className="text-red-400">*</span></label>
              <input
                type="time"
                value={leaveTime}
                onChange={(e) => setLeaveTime(e.target.value)}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Reason <span className="text-red-400">*</span></label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              maxLength={GATE_PASS_REASON_MAX_LENGTH}
              placeholder="e.g. Doctor's appointment at 3 PM, my father is picking me up"
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500 resize-none"
            />
            <p className="text-[11px] text-gray-400 text-right">{reason.length}/{GATE_PASS_REASON_MAX_LENGTH}</p>
          </div>
          {formError && <p className="text-xs text-red-500">{formError}</p>}
          {sent && <p className="text-xs text-emerald-700">{say("Sent. You'll get a notification when your mentor decides.")}</p>}
          <div className="flex justify-end">
            <button
              onClick={handleSubmit}
              disabled={saving}
              className="bg-orange-600 hover:bg-orange-700 text-white text-sm font-medium px-5 py-2 rounded-lg transition-colors disabled:opacity-60"
            >
              {saving ? "Sending…" : "Send request"}
            </button>
          </div>
        </fieldset>
      </div>

      {/* History */}
      <div data-tour="gate-pass-list">
        <h2 className="text-base font-semibold text-gray-800 mb-3">My requests</h2>
        {loading ? (
          <div className="h-20 rounded-xl bg-gray-100 animate-pulse" />
        ) : error ? (
          <p className="rounded-xl border border-gray-200 bg-white p-6 text-center text-sm text-gray-500">Could not load your requests.</p>
        ) : data.passes.length === 0 ? (
          <p className="rounded-xl border border-dashed border-gray-300 bg-white p-6 text-center text-sm text-gray-400">
            You haven&apos;t asked for a gate pass yet.
          </p>
        ) : (
          <div className="space-y-3">
            {data.passes.map((pass) => {
              const rejection = pass.adminDecision?.approved === false ? pass.adminDecision : pass.mentorDecision?.approved === false ? pass.mentorDecision : null;
              return (
                <div key={pass._id} className="rounded-xl border border-gray-200 bg-white p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-semibold text-gray-800">
                          {formatPassDate(pass.date)} · {formatLeaveTime(pass.leaveTime)}
                        </p>
                        <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${GATE_PASS_STATUS_STYLE[pass.status]}`}>
                          {GATE_PASS_STATUS_LABEL[pass.status]}
                        </span>
                      </div>
                      {pass.reason && <p className="text-sm text-gray-600 mt-1">{pass.reason}</p>}
                      {rejection?.note && (
                        <p className="text-xs text-red-600 mt-1">
                          {rejection === pass.adminDecision ? "Admin" : TERMS.mentor}: {rejection.note}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-col items-end gap-2 shrink-0">
                      {pass.status === "approved" && (
                        <button
                          onClick={() => setShowing(pass)}
                          className="text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 rounded-lg"
                        >
                          Show pass
                        </button>
                      )}
                      {OPEN.includes(pass.status) && (
                        <button
                          onClick={() => handleCancel(pass)}
                          disabled={cancellingId === pass._id}
                          className="text-xs font-medium text-gray-500 hover:text-red-600 disabled:opacity-50"
                        >
                          {cancellingId === pass._id ? "Cancelling…" : "Cancel"}
                        </button>
                      )}
                    </div>
                  </div>
                  <Progress pass={pass} />
                </div>
              );
            })}
          </div>
        )}
      </div>

      {showing && <GatePassView pass={showing} onClose={() => { setShowing(null); refetch(); }} />}
    </div>
  );
}
