# Student Fees

How the `finance` module bills students and records offline payments. It is in the Standard and Premium plans. Hostel and transport dues are a separate feature (`src/server/fees`).

There is **no payment gateway**. Admins record money received outside the app. A gateway can later call `recordFeePayment` once it has confirmed a payment.

## From fee to receipt

1. **Fee schedule** (`FeeSchedule`): fee items, academic year, who pays it, and one due date or several installments that add up to the total. It can't be edited after it is created; archive it and make a new one.
2. **Issue**: every matching student gets one `StudentInvoice`. The invoice copies the amounts, name, roll number and class, so later changes don't alter it. Issuing again only bills students who don't have one. Children admitted early aren't billed for a year before they join.
3. **Entries**: payments, discounts, late fees and refunds are added to the invoice's `entries`.
4. **Void**: a mistaken entry is voided with a reason. It stops counting and disappears for the family, but admins always see it. Nothing is deleted.

Archiving a schedule stops new invoices. Invoices already issued stay open and payable. Deleting a student keeps their invoices.

## Money rules

`src/server/finance/ledger.ts` holds them all and calculates in whole paise.

- Due = original total + late fees − discounts. Paid = payments − refunds.
- Outstanding is what's left to pay. Credit is what was overpaid.
- A payment can't be more than the outstanding amount, or dated in the future.
- A discount can't be more than the amount due. On a bill already paid, it creates credit.
- A refund can't be more than the credit. To return money for a fee no longer owed, waive the fee first.
- A late fee is typed in by an admin, only on an overdue bill. Nothing is charged automatically.
- An entry can't be voided if later entries depend on it, for example a payment that has been refunded.
- Payments and discounts cover the earliest due date first.

## Why the history is inside the invoice

MongoDB saves one document all at once or not at all, so a balance can never be saved without its receipt. Each save also checks the invoice's `revision`. If another admin saved first, the change is checked again against the new balance. Each form has a `requestId`, so sending it twice records it once.

The audit log is deleted after 90 days, so it isn't the financial record. The invoice keeps who, when and why.

## Numbers

`INV-000001`, `RCP-000001` and `RFD-000001` each have a counter in `FinanceCounter` that only goes up. A failed save can leave a gap. Numbers are never reused, including voided ones. Unique indexes back this up: if a counter is lost, it moves past the highest number in use.

**Never reset the counters or delete invoices.** If both are lost, old numbers could be given out again.

## Reports

- **Invoices**: billed + late fees − discounts = collected + outstanding − overpaid.
- **Collections**: payments and refunds by the date received or refunded. Voided ones are listed but not counted, so voiding an old payment changes that month's total.
- CSV downloads stop at 10,000 rows and ask for narrower filters. Each download is written to the audit log.
- Class filters use the class the student was in when billed.

## Records from the first draft

Invoices made before this version have no number. They can be viewed but not changed until upgraded:

```bash
npm run scripts:upgrade-finance-records             # report only
npm run scripts:upgrade-finance-records -- --apply  # make the changes, after a backup
```

It keeps old receipt numbers, and skips and lists any invoice whose balance doesn't match its receipts.

## Risks

| Risk | Likelihood | Impact | What prevents it | What's left |
|---|---|---|---|---|
| Overpayment when two admins save at once | Low | High | Revision check, tested with simultaneous payments | After 10 clashes the admin is asked to retry |
| Repeated or reused numbers | Low | High | Counters, unique indexes, recovery | Restoring an old backup can reuse numbers issued after it, unless the counters are checked first ([backups.md](backups.md)) |
| Wrong discount, refund or late fee | Medium | High | Reason required, limits, void | One admin can do each alone |
| Another family's records exposed | Low | High | Role and parent-child checks on every route, tested | None known |
| Reports that don't match records | Low | High | Balance and history saved together, tested | A void changes past totals |
| Very large issue runs cut off by a time limit | Medium | Low | Batches of 500; issuing again finishes the rest | Not tested with thousands of students |
| Hostel or transport dues affected | Low | Medium | Separate code; existing tests still pass | None known |
| Local legal or accounting rules not met | Medium | High | Listed below for review | Needs the client's decision |

## Decisions for the client or their accountant

- Who qualifies for discounts, scholarships and waivers.
- Refund rules, and whether a second person must approve refunds and discounts.
- When to charge late fees, and how much.
- What receipts must show: institution name and address, registration or tax numbers, signature, wording. The name, address and logo come from the site's settings; there is no field for registration or tax numbers yet.
- Whether any fee is taxable.
- Whether gaps in numbering are acceptable, and whether numbers must restart each financial year.
- How long to keep the financial records of students who are deleted.
