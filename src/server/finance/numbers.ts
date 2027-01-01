import FinanceCounter from "@/models/FinanceCounter";
import StudentInvoice from "@/models/StudentInvoice";

// Invoice, receipt and refund numbers: one count each, never restarted and never reused.
// A number is taken before the record is saved, so a failed save leaves a gap, not a repeat.

export type Series = "invoice" | "receipt" | "refund";
const PREFIX: Record<Series, string> = { invoice: "INV", receipt: "RCP", refund: "RFD" };

export const formatNumber = (series: Series, value: number) => `${PREFIX[series]}-${String(value).padStart(6, "0")}`;

export const isDuplicate = (error: unknown) => (error as { code?: number } | null)?.code === 11000;

/** Takes the next `count` numbers in a series. */
export async function takeNumbers(series: Series, count = 1): Promise<string[]> {
  // The unique indexes must exist before any number is used. Remembered by Mongoose after the first call.
  await StudentInvoice.init();
  const last = await raise(series, { $inc: { value: count } });
  return Array.from({ length: count }, (_, index) => formatNumber(series, last - count + 1 + index));
}

/** After a clash (say the counter was deleted): moves the count past the highest number in use. */
export async function catchUp(series: Series): Promise<void> {
  const field = series === "invoice" ? "$number" : "$entries.number";
  const [highest] = await StudentInvoice.aggregate<{ value: number }>([
    ...(series === "invoice" ? [] : [{ $unwind: "$entries" }]),
    { $match: { [field.slice(1)]: { $regex: `^${PREFIX[series]}-[0-9]+$` } } },
    { $group: { _id: null, value: { $max: { $toLong: { $arrayElemAt: [{ $split: [field, "-"] }, 1] } } } } },
  ]);
  if (highest) await raise(series, { $max: { value: Number(highest.value) } });
}

async function raise(series: Series, change: Record<string, unknown>): Promise<number> {
  for (let attempt = 0; ; attempt++) {
    try {
      const counter = await FinanceCounter.findOneAndUpdate({ _id: series }, change, { upsert: true, returnDocument: "after" }).lean<{ value: number }>();
      return counter!.value;
    } catch (error) {
      // Two first-ever requests can both try to create the counter; the loser just tries again.
      if (!isDuplicate(error) || attempt >= 5) throw error;
    }
  }
}
