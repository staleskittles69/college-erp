import { describe, expect, it } from "vitest";
import { formatMoney, isWholePaise, sumRupees } from "@/shared/finance";
import { toCsv } from "@/shared/csv";
import { balanceOf, refuseEntry, refuseVoid, type LedgerEntry, type LedgerInvoice } from "./ledger";
import { adjustmentBody, scheduleBody } from "./schemas";

const day = (value: string) => new Date(value);
const TODAY = day("2026-08-15");
const entry = (kind: LedgerEntry["kind"], amount: number, more: Partial<LedgerEntry> = {}): LedgerEntry => ({ kind, amount, on: TODAY, ...more });
const bill = (entries: LedgerEntry[] = [], total = 1000): LedgerInvoice => ({
  total,
  installments: [
    { dueDate: day("2026-07-01"), amount: total * 0.4 },
    { dueDate: day("2026-10-01"), amount: total * 0.6 },
  ],
  entries,
});

describe("money", () => {
  it("adds paise without drifting", () => {
    expect(sumRupees([0.1, 0.2])).toBe(0.3);
    expect(sumRupees(Array(1000).fill(0.01))).toBe(10);
    expect(formatMoney(1200.5)).toBe("₹1,200.50");
    expect(formatMoney(120000)).toBe("₹1,20,000");
  });

  it("knows which amounts have more than two decimals", () => {
    for (const amount of [0.01, 1.15, 4.35, 99999999.99, 100000000]) expect(isWholePaise(amount)).toBe(true);
    for (const amount of [0.001, 1.005, 99999999.999]) expect(isWholePaise(amount)).toBe(false);
  });
});

describe("balanceOf", () => {
  it("covers the earliest installment first", () => {
    expect(balanceOf(bill())).toMatchObject({ outstanding: 1000, status: "unpaid", nextDueDate: day("2026-07-01") });
    expect(balanceOf(bill([entry("payment", 399.99)]))).toMatchObject({ status: "partial", nextDueDate: day("2026-07-01") });
    expect(balanceOf(bill([entry("payment", 400)]))).toMatchObject({ outstanding: 600, nextDueDate: day("2026-10-01") });
    expect(balanceOf(bill([entry("payment", 1000)]))).toMatchObject({ outstanding: 0, status: "paid", nextDueDate: null });
  });

  it("counts late fees, discounts and refunds, and skips voided entries", () => {
    const balance = balanceOf(bill([entry("late_fee", 50), entry("payment", 1050), entry("discount", 200), entry("refund", 150), entry("payment", 500, { voidedAt: TODAY })]));
    expect(balance).toEqual({ lateFees: 50, discounts: 200, paid: 900, outstanding: 0, credit: 50, status: "paid", nextDueDate: null });
  });
});

describe("refuseEntry", () => {
  it("takes an exact final payment that raw decimals would refuse", () => {
    const invoice = bill([entry("payment", 0.1)], 0.3);
    expect(refuseEntry(invoice, entry("payment", 0.2), TODAY)).toBeNull();
    expect(refuseEntry(invoice, entry("payment", 0.21), TODAY)).toMatch(/Only ₹0.20/);
  });

  it("refuses a future date and a second full payment", () => {
    expect(refuseEntry(bill(), entry("payment", 1, { on: day("2026-08-16") }), TODAY)).toMatch(/future/);
    expect(refuseEntry(bill([entry("payment", 1000)]), entry("payment", 1), TODAY)).toMatch(/Nothing is owed/);
  });

  it("caps a discount at the amount due and a refund at the credit", () => {
    expect(refuseEntry(bill(), entry("discount", 1000), TODAY)).toBeNull();
    expect(refuseEntry(bill([entry("discount", 1)]), entry("discount", 1000), TODAY)).toMatch(/₹999/);
    expect(refuseEntry(bill([entry("payment", 1000)]), entry("refund", 1), TODAY)).toMatch(/hasn't overpaid/);
    const credit = bill([entry("payment", 1000), entry("discount", 100)]);
    expect(refuseEntry(credit, entry("refund", 100), TODAY)).toBeNull();
    expect(refuseEntry(credit, entry("refund", 100.01), TODAY)).toMatch(/Only ₹100/);
  });

  it("only adds a late fee once the due date has passed", () => {
    expect(refuseEntry(bill(), entry("late_fee", 50), TODAY)).toBeNull();
    expect(refuseEntry(bill(), entry("late_fee", 50, { on: day("2026-07-01") }), day("2026-07-01"))).toMatch(/overdue/);
    expect(refuseEntry(bill([entry("payment", 400)]), entry("late_fee", 50), TODAY)).toMatch(/overdue/);
  });
});

describe("refuseVoid", () => {
  it("protects entries that others depend on", () => {
    const refunded = bill([entry("payment", 1000), entry("discount", 100), entry("refund", 100)]);
    expect(refuseVoid(refunded, 0)).toMatch(/refund first/);
    expect(refuseVoid(refunded, 1)).toBeNull();
    expect(refuseVoid(refunded, 2)).toBeNull();
    expect(refuseVoid(bill([entry("late_fee", 50), entry("discount", 1050)]), 0)).toMatch(/discount first/);
    expect(refuseVoid(bill([entry("payment", 5, { voidedAt: TODAY })]), 0)).toMatch(/already/);
  });
});

describe("toCsv", () => {
  it("quotes text and disarms spreadsheet formulas, but leaves numbers alone", () => {
    expect(toCsv(["Name", "Amount"], [['Rao, "Asha"', -5], ["=1+1", 2.5], [" @cmd", null]])).toBe('Name,Amount\r\n"Rao, ""Asha""",-5\r\n\'=1+1,2.5\r\n\' @cmd,\r\n');
  });
});

describe("form checks", () => {
  const schedule = { name: "Tuition", academicYear: "2026-27", dueDate: "2026-07-01", items: [{ label: "Tuition", amount: 1000 }] };
  const ok = (body: unknown) => scheduleBody.safeParse(body).success;

  it("checks schedules", () => {
    expect(ok(schedule)).toBe(true);
    for (const wrong of [
      { academicYear: "2026-28" },
      { dueDate: "2026-02-31" },
      { dueDate: undefined },
      { items: [] },
      { items: [{ label: "Tuition", amount: 0 }] },
      { items: [{ label: "Tuition", amount: 1.005 }] },
      { items: [{ label: "Tuition", amount: 100000001 }] },
      { section: "Section 1" },
    ]) expect(ok({ ...schedule, ...wrong }), JSON.stringify(wrong)).toBe(false);
  });

  it("makes installments add up and run in order", () => {
    const parts = (first: number, second: number, date = "2026-10-01") => ({
      ...schedule,
      installments: [{ label: "One", dueDate: "2026-07-01", amount: first }, { label: "Two", dueDate: date, amount: second }],
    });
    expect(ok(parts(400.5, 599.5))).toBe(true);
    expect(ok(parts(400, 599))).toBe(false);
    expect(ok(parts(400, 600, "2026-07-01"))).toBe(false);
  });

  it("needs a reason for an adjustment", () => {
    const body = { kind: "late_fee", amount: 5, requestId: crypto.randomUUID() };
    expect(adjustmentBody.safeParse({ ...body, reason: "  " }).success).toBe(false);
    expect(adjustmentBody.safeParse({ ...body, reason: "Paid late" }).success).toBe(true);
    expect(adjustmentBody.safeParse({ ...body, kind: "discount", reason: "Paid late" }).success).toBe(false);
  });
});
