import mongoose, { Schema, model, models } from "mongoose";

export interface IMarks {
  _id: mongoose.Types.ObjectId;
  studentId: mongoose.Types.ObjectId;
  subject: string;
  examType: string;
  obtained: number;
  max: number;
  // Set in schools only, so last year's marks stay out of this year's report card.
  academicYear?: number;
  term?: 1 | 2;
  createdAt: Date;
  updatedAt: Date;
}

const MarksSchema = new Schema<IMarks>(
  {
    studentId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    subject: { type: String, required: true },
    examType: { type: String, required: true },
    obtained: { type: Number, required: true },
    max: { type: Number, required: true },
    academicYear: { type: Number },
    term: { type: Number, enum: [1, 2] },
  },
  { timestamps: true }
);

MarksSchema.index({ studentId: 1 });
// Schools: one mark per exam each term. College marks have no academicYear, so this skips them.
MarksSchema.index(
  { studentId: 1, subject: 1, examType: 1, academicYear: 1, term: 1 },
  { unique: true, partialFilterExpression: { academicYear: { $exists: true } } }
);

export default models.Marks ?? model<IMarks>("Marks", MarksSchema);
