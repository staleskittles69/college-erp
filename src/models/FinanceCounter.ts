import { Schema, model, models } from "mongoose";

/** The last number used in one series ("invoice", "receipt", "refund"). It only ever goes up. */
export interface IFinanceCounter {
  _id: string;
  value: number;
}

const FinanceCounterSchema = new Schema<IFinanceCounter>({
  _id: { type: String, required: true },
  value: { type: Number, default: 0 },
});

export default models.FinanceCounter ?? model<IFinanceCounter>("FinanceCounter", FinanceCounterSchema);
