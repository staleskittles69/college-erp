"use client";

import { say } from "@/shared/institution";
import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, ShieldCheck, WifiOff, X } from "lucide-react";
import { formatLeaveTime, formatPassDate, GATE_PASS_QR_SLICE_SECONDS, GatePassItem, GatePassState } from "@/lib/gatePass";
import { yearLabel } from "@/lib/academics";

interface QrResponse {
  state: GatePassState;
  qr?: string;
  serverTime?: string;
  refreshAt?: string;
  pass: GatePassItem;
}

// After this long without a fresh answer from the server, the pass stops showing as verified.
const STALE_AFTER_MS = 45_000;

function formatStamp(value: string) {
  return new Date(value).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

function formatClock(date: Date) {
  return date.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true });
}

// Full-screen gate pass. The QR is fetched from the server and replaced every 30 seconds, the clock
// ticks and a shimmer keeps moving, so a screenshot or a made-up image is easy to tell apart from the real thing.
export default function GatePassView({ pass: initialPass, onClose }: { pass: GatePassItem; onClose: () => void }) {
  const [data, setData] = useState<QrResponse | null>(null);
  const [lastVerifiedAt, setLastVerifiedAt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(() => new Date());
  // Server time minus phone time, so the countdown follows the server even if the phone's clock is off.
  const [clockOffset, setClockOffset] = useState(0);
  const loading = useRef(false);
  const lastAttemptAt = useRef(0);

  const load = useCallback(async () => {
    if (loading.current) return;
    loading.current = true;
    lastAttemptAt.current = Date.now();
    try {
      const response = await fetch(`/api/gate-passes/${initialPass._id}/qr`, { credentials: "include", cache: "no-store" });
      const result: QrResponse | { error: string } = await response.json();
      if (!response.ok || !("state" in result)) throw new Error();
      if (result.serverTime) setClockOffset(new Date(result.serverTime).getTime() - Date.now());
      setData(result);
      setLastVerifiedAt(Date.now());
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      loading.current = false;
    }
  }, [initialPass._id]);

  useEffect(() => { load(); }, [load]);

  // One tick a second drives the clock, the countdown and fetching the next QR when it's due (only while the tab is visible).
  useEffect(() => {
    const tick = setInterval(() => {
      setNow(new Date());
      if (document.visibilityState !== "visible") return;
      const refreshAt = data?.refreshAt ? new Date(data.refreshAt).getTime() : 0;
      const qrDue = refreshAt > 0 && Date.now() + clockOffset >= refreshAt;
      // Otherwise re-check now and then (e.g. waiting for the pass to open), sooner after a failure.
      const recheckDue = Date.now() - lastAttemptAt.current >= (failed ? 5_000 : 25_000);
      if (qrDue || recheckDue) load();
    }, 1000);
    return () => clearInterval(tick);
  }, [clockOffset, data?.refreshAt, failed, load]);

  // Coming back to the tab: get a fresh code straight away.
  useEffect(() => {
    function handleVisibility() { if (document.visibilityState === "visible") load(); }
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, [load]);

  const pass = data?.pass ?? initialPass;
  const state = data?.state;
  const verified = !failed && lastVerifiedAt > 0 && now.getTime() - lastVerifiedAt < STALE_AFTER_MS;
  const live = verified && state === "active" && Boolean(data?.qr);
  const secondsLeft = data?.refreshAt
    ? Math.max(0, Math.ceil((new Date(data.refreshAt).getTime() - (now.getTime() + clockOffset)) / 1000))
    : 0;
  const ringProgress = secondsLeft / GATE_PASS_QR_SLICE_SECONDS;

  return (
    <div className="fixed inset-0 z-50 bg-gray-900/80 overflow-y-auto" role="dialog" aria-modal="true" aria-label="Gate pass">
      <div className="min-h-full flex items-start sm:items-center justify-center p-4">
        <div className="w-full max-w-sm bg-white rounded-2xl overflow-hidden shadow-2xl">
          {/* Header: green and moving when verified, grey otherwise */}
          <div className={`relative px-5 py-4 text-white ${live ? "bg-gradient-to-br from-emerald-600 to-emerald-500" : "bg-gray-500"}`}>
            {live && <div className="gate-pass-shimmer absolute inset-0 pointer-events-none" />}
            <div className="relative flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold tracking-[0.2em] uppercase opacity-90">Gate Pass</p>
                <p className="text-2xl font-bold mt-0.5 flex items-center gap-2">
                  {live ? <><ShieldCheck size={24} /> VALID</> : state === "not_yet" ? "NOT OPEN YET" : state === "expired" ? "EXPIRED" : "CHECKING…"}
                </p>
              </div>
              <button onClick={onClose} aria-label="Close" className="p-1.5 rounded-lg hover:bg-white/20 transition-colors">
                <X size={20} />
              </button>
            </div>
            <p className="relative font-mono text-3xl font-bold mt-3 tabular-nums">{formatClock(now)}</p>
            <p className="relative text-xs opacity-90">
              {now.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
            </p>
          </div>

          {/* QR */}
          <div className="px-5 pt-5 flex flex-col items-center">
            {live && data?.qr ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={data.qr} alt="Gate pass QR code" className="w-56 h-56" />
                <div className="flex items-center gap-2 mt-2 text-xs text-gray-500">
                  <svg width="18" height="18" viewBox="0 0 20 20" className="-rotate-90">
                    <circle cx="10" cy="10" r="8" fill="none" stroke="#e5e7eb" strokeWidth="3" />
                    <circle
                      cx="10" cy="10" r="8" fill="none" stroke="#059669" strokeWidth="3"
                      strokeDasharray={2 * Math.PI * 8}
                      strokeDashoffset={2 * Math.PI * 8 * (1 - ringProgress)}
                      className="transition-[stroke-dashoffset] duration-1000 ease-linear"
                    />
                  </svg>
                  New code in {secondsLeft}s
                </div>
              </>
            ) : (
              <div className="w-56 h-56 rounded-xl bg-gray-100 flex flex-col items-center justify-center text-center px-6 gap-2">
                {failed ? (
                  <>
                    <WifiOff size={28} className="text-gray-400" />
                    <p className="text-sm font-medium text-gray-600">Can&apos;t verify right now</p>
                    <p className="text-xs text-gray-500">Check your internet connection. Retrying…</p>
                  </>
                ) : state === "not_yet" ? (
                  <p className="text-sm font-medium text-gray-600">
                    Opens at {new Date(pass.opensAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}
                  </p>
                ) : state === "expired" ? (
                  <p className="text-sm font-medium text-gray-600">This pass has expired.</p>
                ) : (
                  <p className="text-sm text-gray-400">Loading…</p>
                )}
              </div>
            )}
          </div>

          {/* Who and when */}
          <div className="px-5 py-4 text-center border-b border-gray-100">
            <p className="text-lg font-bold text-gray-900">{pass.studentName}</p>
            <p className="font-mono text-sm text-gray-600">{pass.rollNo}</p>
            <p className="text-xs text-gray-500 mt-1">
              {[pass.branch, pass.year ? yearLabel(pass.year) : "", pass.section].filter(Boolean).join(" · ")}
            </p>
            <p className="text-sm font-semibold text-orange-700 mt-3">
              {formatPassDate(pass.date)} · leaving {formatLeaveTime(pass.leaveTime)}
            </p>
            {pass.reason && <p className="text-xs text-gray-500 mt-1">{pass.reason}</p>}
          </div>

          {/* Approval chain */}
          <ul className="px-5 py-4 space-y-2.5 text-xs">
            {pass.source === "admin_direct" ? (
              <li className="flex items-start gap-2">
                <CheckCircle2 size={15} className="text-emerald-600 mt-px shrink-0" />
                <span className="text-gray-700">
                  Emergency pass issued by <span className="font-semibold">{pass.adminDecision?.name ?? "Admin"}</span>
                  {pass.adminDecision && <span className="text-gray-400"> · {formatStamp(pass.adminDecision.at)}</span>}
                </span>
              </li>
            ) : (
              <>
                {pass.mentorDecision?.approved && (
                  <li className="flex items-start gap-2">
                    <CheckCircle2 size={15} className="text-emerald-600 mt-px shrink-0" />
                    <span className="text-gray-700">
                      Mentor <span className="font-semibold">{pass.mentorDecision.name}</span>
                      <span className="text-gray-400"> · {formatStamp(pass.mentorDecision.at)}</span>
                      {pass.mentorDecision.parentConfirmed && <span className="block text-emerald-700 font-medium">Parent confirmed ✓</span>}
                    </span>
                  </li>
                )}
                {pass.adminDecision?.approved && (
                  <li className="flex items-start gap-2">
                    <CheckCircle2 size={15} className="text-emerald-600 mt-px shrink-0" />
                    <span className="text-gray-700">
                      Admin <span className="font-semibold">{pass.adminDecision.name}</span>
                      <span className="text-gray-400"> · {formatStamp(pass.adminDecision.at)}</span>
                    </span>
                  </li>
                )}
              </>
            )}
          </ul>

          <p className="px-5 pb-5 text-[11px] text-gray-400 text-center">
            {verified ? say("Checked live with the college server just now.") : "Not verified. A screenshot of this pass is not valid."}
          </p>
        </div>
      </div>
    </div>
  );
}
