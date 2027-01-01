"use client";

import { useState } from "react";
import { sendJson } from "@/lib/sendJson";
import { collegeDateISO } from "@/lib/utils";
import { DISCOUNT_LABELS, DISCOUNT_TYPES, formatMoney, METHOD_LABELS, PAYMENT_METHODS, type AdminEntryDTO, type EntryKind, type InvoiceDTO } from "@/shared/finance";
import { Field, FormDialog, inputClass } from "./parts";

export type AdminInvoice = InvoiceDTO<AdminEntryDTO>;

const WORDS: Record<EntryKind, { title: string; submit: string }> = {
  payment: { title: "Record a payment", submit: "Record payment" },
  discount: { title: "Reduce this bill", submit: "Reduce bill" },
  late_fee: { title: "Add a late fee", submit: "Add late fee" },
  refund: { title: "Record a refund", submit: "Record refund" },
};

/** Adds a payment, discount, late fee or refund to one invoice. */
export function EntryForm({ invoice, kind, onClose, onSaved }: { invoice: AdminInvoice; kind: EntryKind; onClose: () => void; onSaved: (invoice: AdminInvoice) => void }) {
  // One id per opened form: sending it twice can't record it twice.
  const [requestId] = useState(() => crypto.randomUUID());
  const money = kind === "payment" || kind === "refund";
  const [amount, setAmount] = useState(kind === "payment" ? String(invoice.outstanding) : kind === "refund" ? String(invoice.credit) : "");
  const [method, setMethod] = useState("cash");
  const [on, setOn] = useState(collegeDateISO());
  const [reference, setReference] = useState("");
  const [discountType, setDiscountType] = useState("discount");
  const [words, setWords] = useState("");
  const { title, submit } = WORDS[kind];
  const subtitle = kind === "payment" ? `${formatMoney(invoice.outstanding)} is still owed` : kind === "refund" ? `${formatMoney(invoice.credit)} has been overpaid` : `${formatMoney(invoice.due)} is due in total`;

  return (
    <FormDialog
      title={title}
      subtitle={`${invoice.studentName} · ${subtitle}`}
      submitLabel={submit}
      onClose={onClose}
      onSubmit={async () => {
        const path = kind === "payment" ? "payments" : kind === "refund" ? "refunds" : "adjustments";
        const result = await sendJson<{ invoice: AdminInvoice }>(`/api/admin/finance/invoices/${invoice.id}/${path}`, "POST", {
          amount: Number(amount),
          requestId,
          ...(money ? { method, on, ...(reference.trim() && { reference }) } : { kind, ...(kind === "discount" && { discountType }) }),
          ...(kind === "payment" ? words.trim() && { note: words } : { reason: words }),
        });
        onSaved(result.invoice);
      }}
    >
      {kind === "refund" && <p className="text-sm text-gray-600">This only records money you have already given back. It doesn&apos;t send any.</p>}
      {kind === "discount" && (
        <Field label="Type">
          <select value={discountType} onChange={(event) => setDiscountType(event.target.value)} className={inputClass}>
            {DISCOUNT_TYPES.map((type) => <option key={type} value={type}>{DISCOUNT_LABELS[type]}</option>)}
          </select>
        </Field>
      )}
      <Field label="Amount in rupees"><input autoFocus required type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} className={inputClass} /></Field>
      {money && (
        <>
          <div className="grid grid-cols-2 gap-4">
            <Field label={kind === "refund" ? "Refunded on" : "Received on"}><input required type="date" max={collegeDateISO()} value={on} onChange={(event) => setOn(event.target.value)} className={inputClass} /></Field>
            <Field label="Method">
              <select value={method} onChange={(event) => setMethod(event.target.value)} className={inputClass}>
                {PAYMENT_METHODS.map((option) => <option key={option} value={option}>{METHOD_LABELS[option]}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Reference, shown on the receipt (optional)"><input maxLength={100} value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Transaction or cheque number" className={inputClass} /></Field>
        </>
      )}
      <Field label={kind === "payment" ? "Note, only staff see it (optional)" : "Reason, only staff see it"}>
        <textarea required={kind !== "payment"} minLength={kind === "payment" ? undefined : 3} maxLength={kind === "payment" ? 500 : 300} rows={2} value={words} onChange={(event) => setWords(event.target.value)} className={inputClass} />
      </Field>
    </FormDialog>
  );
}

export function VoidForm({ invoice, entry, name, onClose, onSaved }: { invoice: AdminInvoice; entry: AdminEntryDTO; name: string; onClose: () => void; onSaved: (invoice: AdminInvoice) => void }) {
  const [reason, setReason] = useState("");
  return (
    <FormDialog
      title={`Void ${name}?`}
      subtitle={formatMoney(entry.amount)}
      submitLabel="Void entry"
      danger
      onClose={onClose}
      onSubmit={async () => onSaved(await sendJson<AdminInvoice>(`/api/admin/finance/invoices/${invoice.id}/entries/${entry.id}/void`, "POST", { reason }))}
    >
      <p className="text-sm text-gray-600">Use this for an entry made by mistake. It stops counting towards the balance and disappears for the family, but stays in this history. This can&apos;t be undone.</p>
      <Field label="Reason"><textarea autoFocus required minLength={3} maxLength={300} rows={2} value={reason} onChange={(event) => setReason(event.target.value)} className={inputClass} /></Field>
    </FormDialog>
  );
}
