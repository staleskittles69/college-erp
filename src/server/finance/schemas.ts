import { z } from "zod";
import { DISCOUNT_TYPES, INVOICE_FILTERS, MAX_AMOUNT, PAYMENT_METHODS, isWholePaise, sumRupees } from "@/shared/finance";
import { classFitsBranch, isoDate, objectId, requiredText, WRONG_STAGE, yearOfStudy } from "@/server/http/schemas";
import { say } from "@/shared/institution";

const amount = z
  .number({ error: "Enter an amount" })
  .positive({ error: "The amount must be more than zero" })
  .max(MAX_AMOUNT, { error: "That amount is too large" })
  .refine(isWholePaise, { error: "Use no more than two decimal places" });

const day = (message: string) => isoDate(message).transform((value) => new Date(value));
const optional = (max: number) => z.string().trim().max(max, { error: `Keep it under ${max} characters.` }).optional();
const reason = z.string({ error: "Give a reason" }).trim().min(3, { error: "Give a reason" }).max(300, { error: "Keep the reason under 300 characters." });
const requestId = z.uuid({ error: "Refresh the page and try again" });
const method = z.enum(PAYMENT_METHODS, { error: "Pick how it was paid" });

/** "2026-27": the second part must be the year after. */
const academicYear = z
  .string({ error: "Pick an academic year" })
  .refine((value) => /^20\d{2}-\d{2}$/.test(value) && (Number(value.slice(0, 4)) + 1) % 100 === Number(value.slice(5)), { error: "The academic year must look like 2026-27" });

export const scheduleBody = z
  .object({
    name: requiredText("Name the fee schedule", 100),
    academicYear,
    dueDate: day("Pick a due date").optional(),
    items: z.array(z.object({ label: requiredText("Name every fee item", 100), amount })).min(1, { error: "Add at least one fee item" }).max(30, { error: "Use 30 fee items or fewer" }),
    installments: z
      .array(z.object({ label: requiredText("Name every installment", 100), dueDate: day("Pick a due date for every installment"), amount }))
      .min(1)
      .max(12, { error: "Use 12 installments or fewer" })
      .optional(),
    branch: requiredText(say("Pick a branch"), 80).optional(),
    year: yearOfStudy().optional(),
    section: requiredText("Pick a section", 80).optional(),
  })
  .refine((body) => !body.section || (body.branch && body.year), { error: say("Pick a branch and year for that section") })
  .refine((body) => classFitsBranch(body.branch, body.year), { error: WRONG_STAGE })
  .refine((body) => body.installments || body.dueDate, { error: "Pick a due date" })
  .refine((body) => !body.installments || sumRupees(body.installments.map((part) => part.amount)) === sumRupees(body.items.map((item) => item.amount)), {
    error: "The installments must add up to the fee total",
  })
  .refine((body) => !body.installments || body.installments.every((part, index, all) => index === 0 || part.dueDate > all[index - 1].dueDate), {
    error: "Each installment must be due after the one before it",
  })
  .transform(({ dueDate, installments, ...rest }) => ({
    ...rest,
    installments: installments ?? [{ label: "Full payment", dueDate: dueDate!, amount: sumRupees(rest.items.map((item) => item.amount)) }],
  }));

export const paymentBody = z.object({ amount, method, on: day("Pick the date it was received"), reference: optional(100), note: optional(500), requestId });
export const refundBody = z.object({ amount, method, on: day("Pick the date it was refunded"), reference: optional(100), reason, requestId });
export const adjustmentBody = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("discount"), discountType: z.enum(DISCOUNT_TYPES, { error: "Pick a type" }), amount, reason, requestId }),
  z.object({ kind: z.literal("late_fee"), amount, reason, requestId }),
]);
export const voidBody = z.object({ reason });
export const entryParams = z.object({ id: objectId(), entryId: objectId("Invalid entry") });

const classFilter = {
  branch: z.string().max(80).optional(),
  year: z.coerce.number().int().min(1).max(20).optional(),
  section: z.string().max(80).optional(),
};
const page = z.coerce.number().int().min(1).max(100_000).default(1);

export const invoiceQuery = z.object({
  ...classFilter,
  status: z.enum(INVOICE_FILTERS).optional(),
  search: z.string().trim().max(100).optional(),
  scheduleId: objectId("Invalid fee schedule").optional(),
  page,
});

export const collectionQuery = z
  .object({ ...classFilter, from: isoDate().optional(), to: isoDate().optional(), method: z.enum(PAYMENT_METHODS).optional(), page })
  .refine((query) => !query.from || !query.to || query.from <= query.to, { error: "The start date must be before the end date" });
