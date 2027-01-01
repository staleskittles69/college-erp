"use client";

import { useState } from "react";
import { CalendarDays, Plus, Trash2 } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { useFetch } from "@/hooks/useFetch";
import { classLabel } from "@/lib/academics";
import { formatCalendarDate } from "@/lib/format/date";
import { sendJson } from "@/lib/sendJson";
import { yearName } from "@/lib/terms";
import { collegeDateISO } from "@/lib/utils";
import { academicStartYear } from "@/lib/utils/rollNumber";
import { formatMoney, sumRupees, type FeeScheduleDTO } from "@/shared/finance";
import { ANY_CLASS, ClassPicker, Field, FormDialog, inputClass, Loading, LoadFailed, plainButton, primaryButton } from "./parts";

const classOf = (schedule: FeeScheduleDTO) =>
  [schedule.branch, schedule.year && classLabel(schedule.year), schedule.section].filter(Boolean).join(" ") || "All students";

export function SchedulesTab() {
  const { data: schedules, loading, error, refetch } = useFetch<FeeScheduleDTO[]>("/api/admin/finance/schedules", []);
  const [creating, setCreating] = useState(false);
  const [confirming, setConfirming] = useState<{ action: "issue" | "archive"; schedule: FeeScheduleDTO } | null>(null);
  const [message, setMessage] = useState("");

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <p role="status" className="text-sm text-green-700">{message}</p>
        <button onClick={() => setCreating(true)} className={primaryButton}><Plus size={16} /> New fee schedule</button>
      </div>
      {loading ? <Loading /> : error ? <LoadFailed onRetry={refetch} /> : schedules.length === 0 ? (
        <EmptyState icon={<CalendarDays size={28} />} title="No fee schedules yet" subtitle="Create one, then issue it to bill the students in a class." />
      ) : schedules.map((schedule) => (
        <section key={schedule.id} className="bg-white rounded-xl border border-gray-200 p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="font-semibold text-gray-900">{schedule.name} {!schedule.active && <span className="ml-1 rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-600">Archived</span>}</h2>
              <p className="text-sm text-gray-500 mt-0.5">{schedule.academicYear} · {classOf(schedule)}</p>
            </div>
            <p className="text-lg font-bold text-gray-900 tabular-nums">{formatMoney(schedule.total)}</p>
          </div>
          <p className="mt-3 text-sm text-gray-600">{schedule.items.map((item) => `${item.label} ${formatMoney(item.amount)}`).join(", ")}</p>
          <p className="mt-1 text-sm text-gray-600">
            {schedule.installments.length > 1
              ? schedule.installments.map((part) => `${part.label}: ${formatMoney(part.amount)} by ${formatCalendarDate(part.dueDate)}`).join("; ")
              : `Due ${formatCalendarDate(schedule.dueDate)}`}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-4">
            <p className="text-sm text-gray-500">
              {schedule.issuedCount === 0 ? "Not issued yet" : `${schedule.issuedCount} invoices · ${formatMoney(schedule.collected)} collected of ${formatMoney(schedule.billed)}`}
            </p>
            {schedule.active && (
              <div className="flex gap-2">
                <button onClick={() => setConfirming({ action: "archive", schedule })} className={plainButton}>Archive</button>
                <button onClick={() => setConfirming({ action: "issue", schedule })} className={primaryButton}>{schedule.issuedCount ? "Bill new students" : "Issue invoices"}</button>
              </div>
            )}
          </div>
        </section>
      ))}

      {creating && <ScheduleForm onClose={() => setCreating(false)} onSaved={() => { setCreating(false); setMessage("Fee schedule created. Issue it when you're ready to bill."); refetch(); }} />}
      {confirming?.action === "issue" && (
        <FormDialog
          title={`Issue ${confirming.schedule.name}?`}
          submitLabel="Issue invoices"
          onClose={() => setConfirming(null)}
          onSubmit={async () => {
            const { issued, alreadyIssued } = await sendJson<{ issued: number; alreadyIssued: number }>(`/api/admin/finance/schedules/${confirming.schedule.id}/issue`, "POST");
            setMessage(`${issued} new invoices issued. ${alreadyIssued} students already had one.`);
            setConfirming(null);
            refetch();
          }}
        >
          <p className="text-sm text-gray-600">Each student in <b>{classOf(confirming.schedule)}</b> without this invoice gets one for <b>{formatMoney(confirming.schedule.total)}</b>. Families see it straight away.</p>
          <p className="text-sm text-gray-600">Invoices can&apos;t be deleted. A wrong one has to be corrected with a waiver.</p>
        </FormDialog>
      )}
      {confirming?.action === "archive" && (
        <FormDialog
          title={`Archive ${confirming.schedule.name}?`}
          submitLabel="Archive"
          onClose={() => setConfirming(null)}
          onSubmit={async () => {
            await sendJson(`/api/admin/finance/schedules/${confirming.schedule.id}/archive`, "POST");
            setMessage("Fee schedule archived.");
            setConfirming(null);
            refetch();
          }}
        >
          <p className="text-sm text-gray-600">It can&apos;t be issued again, and archiving can&apos;t be undone. Invoices already issued stay open and can still be paid.</p>
        </FormDialog>
      )}
    </div>
  );
}

function ScheduleForm({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const start = academicStartYear();
  const [name, setName] = useState("");
  const [academicYear, setAcademicYear] = useState(yearName(start));
  const [place, setPlace] = useState(ANY_CLASS);
  const [items, setItems] = useState([{ label: "", amount: "" }]);
  const [parts, setParts] = useState([{ label: "Installment 1", dueDate: collegeDateISO(), amount: "" }]);
  const total = sumRupees(items.map((item) => Number(item.amount) || 0));
  const split = parts.length > 1;
  const left = sumRupees([total, ...parts.map((part) => -(Number(part.amount) || 0))]);
  const change = <T,>(list: T[], index: number, patch: Partial<T>) => list.map((row, position) => (position === index ? { ...row, ...patch } : row));

  return (
    <FormDialog
      title="New fee schedule"
      subtitle="It can't be edited later, so check the amounts."
      submitLabel="Create schedule"
      maxWidth="max-w-2xl"
      onClose={onClose}
      onSubmit={async () => {
        await sendJson("/api/admin/finance/schedules", "POST", {
          name,
          academicYear,
          items: items.map((item) => ({ label: item.label, amount: Number(item.amount) })),
          ...(split ? { installments: parts.map((part) => ({ ...part, amount: Number(part.amount) })) } : { dueDate: parts[0].dueDate }),
          ...(place.branch && { branch: place.branch }),
          ...(place.year && { year: Number(place.year) }),
          ...(place.section && { section: place.section }),
        });
        onSaved();
      }}
    >
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Name"><input autoFocus required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} placeholder="Tuition fee" className={inputClass} /></Field>
        <Field label="Academic year">
          <select value={academicYear} onChange={(event) => setAcademicYear(event.target.value)} className={inputClass}>
            {[start - 1, start, start + 1].map((year) => <option key={year}>{yearName(year)}</option>)}
          </select>
        </Field>
      </div>
      <fieldset>
        <legend className="text-xs font-medium text-gray-600 mb-1">Who pays it</legend>
        <div className="flex flex-wrap gap-2"><ClassPicker value={place} onChange={setPlace} /></div>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="text-xs font-medium text-gray-600 mb-1">Fee items</legend>
        {items.map((item, index) => (
          <div key={index} className="flex gap-2">
            <input aria-label={`Item ${index + 1} name`} required maxLength={100} value={item.label} onChange={(event) => setItems(change(items, index, { label: event.target.value }))} placeholder="Tuition" className={inputClass} />
            <input aria-label={`Item ${index + 1} amount in rupees`} required type="number" min="0.01" step="0.01" value={item.amount} onChange={(event) => setItems(change(items, index, { amount: event.target.value }))} placeholder="₹" className={`${inputClass} max-w-36`} />
            {items.length > 1 && <button type="button" aria-label={`Remove item ${index + 1}`} onClick={() => setItems(items.filter((_, position) => position !== index))} className="p-2 text-gray-400 hover:text-red-600"><Trash2 size={16} /></button>}
          </div>
        ))}
        <div className="flex items-center justify-between">
          <button type="button" disabled={items.length >= 30} onClick={() => setItems([...items, { label: "", amount: "" }])} className="text-sm font-medium text-orange-700 hover:underline">Add item</button>
          <p className="text-sm font-semibold text-gray-900 tabular-nums">Total {formatMoney(total)}</p>
        </div>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="text-xs font-medium text-gray-600 mb-1">{split ? "Installments" : "Due date"}</legend>
        {parts.map((part, index) => (
          <div key={index} className="flex flex-wrap sm:flex-nowrap gap-2">
            {split && <input aria-label={`Installment ${index + 1} name`} required maxLength={100} value={part.label} onChange={(event) => setParts(change(parts, index, { label: event.target.value }))} className={inputClass} />}
            <input aria-label={split ? `Installment ${index + 1} due date` : "Due date"} required type="date" value={part.dueDate} onChange={(event) => setParts(change(parts, index, { dueDate: event.target.value }))} className={`${inputClass} max-w-44`} />
            {split && <input aria-label={`Installment ${index + 1} amount in rupees`} required type="number" min="0.01" step="0.01" value={part.amount} onChange={(event) => setParts(change(parts, index, { amount: event.target.value }))} placeholder="₹" className={`${inputClass} max-w-36`} />}
            {split && <button type="button" aria-label={`Remove installment ${index + 1}`} onClick={() => setParts(parts.filter((_, position) => position !== index))} className="p-2 text-gray-400 hover:text-red-600"><Trash2 size={16} /></button>}
          </div>
        ))}
        <div className="flex items-center justify-between">
          <button type="button" disabled={parts.length >= 12} onClick={() => setParts([...parts, { label: `Installment ${parts.length + 1}`, dueDate: "", amount: "" }])} className="text-sm font-medium text-orange-700 hover:underline">{split ? "Add installment" : "Split into installments"}</button>
          {split && left !== 0 && <p className="text-sm text-amber-700">{left > 0 ? `${formatMoney(left)} not covered yet` : `${formatMoney(-left)} too much`}</p>}
        </div>
      </fieldset>
    </FormDialog>
  );
}
