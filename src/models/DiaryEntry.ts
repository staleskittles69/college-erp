import mongoose, { Schema, model, models } from "mongoose";

// Schools: homework or a note a teacher leaves for one class on one day.
export interface IDiaryEntry {
  _id: mongoose.Types.ObjectId;
  branch: string;
  year: number;
  section: string;
  /** YYYY-MM-DD */
  date: string;
  kind: "homework" | "note";
  /** Empty for a general entry. */
  subject: string;
  body: string;
  /** YYYY-MM-DD, homework only. */
  dueDate?: string;
  teacherUserId: mongoose.Types.ObjectId;
  teacherName: string;
  createdAt: Date;
}

const DiaryEntrySchema = new Schema<IDiaryEntry>(
  {
    branch: { type: String, required: true },
    year: { type: Number, required: true },
    section: { type: String, required: true },
    date: { type: String, required: true },
    kind: { type: String, enum: ["homework", "note"], required: true },
    subject: { type: String, default: "" },
    body: { type: String, required: true },
    dueDate: { type: String },
    teacherUserId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    teacherName: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
DiaryEntrySchema.index({ branch: 1, year: 1, section: 1, date: -1 });

export default models.DiaryEntry ?? model<IDiaryEntry>("DiaryEntry", DiaryEntrySchema);
