import mongoose, { Schema, model, models } from "mongoose";

export interface IFeeSchedule {
  _id: mongoose.Types.ObjectId;
  name: string;
  /** "2026-27" */
  academicYear: string;
  /** The first (or only) installment's due date. */
  dueDate: Date;
  items: { label: string; amount: number }[];
  /** Always adds up to the items. A fee paid in one go has one. */
  installments: { label: string; dueDate: Date; amount: number }[];
  branch?: string;
  year?: number;
  section?: string;
  active: boolean;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const FeeScheduleSchema = new Schema<IFeeSchedule>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    academicYear: { type: String, required: true, trim: true, maxlength: 20 },
    dueDate: { type: Date, required: true },
    items: {
      type: [{ _id: false, label: { type: String, required: true, trim: true, maxlength: 100 }, amount: { type: Number, required: true, min: 0 } }],
      required: true,
      validate: { validator: (items: unknown[]) => items.length > 0, message: "Add at least one fee item" },
    },
    installments: [
      { _id: false, label: { type: String, required: true, trim: true, maxlength: 100 }, dueDate: { type: Date, required: true }, amount: { type: Number, required: true, min: 0 } },
    ],
    branch: { type: String, trim: true },
    year: { type: Number, min: 1 },
    section: { type: String, trim: true },
    active: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

FeeScheduleSchema.index({ createdAt: -1 });

export default models.FeeSchedule ?? model<IFeeSchedule>("FeeSchedule", FeeScheduleSchema);
