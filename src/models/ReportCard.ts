import mongoose, { Schema, model, models } from "mongoose";

export interface ReportCardSubject {
  subject: string;
  exams: { examType: string; obtained: number; max: number }[];
  obtained: number;
  max: number;
  pct: number;
  grade: string;
}

/** Everything printed on the card, copied when it is published so later edits can't change it. */
export interface ReportCardContent {
  name: string;
  rollNo: string;
  className: string;
  classTeacher: string;
  subjects: ReportCardSubject[];
  obtained: number;
  max: number;
  pct: number;
  grade: string;
  attendance: { present: number; total: number };
  remarks: string;
  result: string;
}

export interface IReportCard {
  _id: mongoose.Types.ObjectId;
  studentId: mongoose.Types.ObjectId;
  academicYear: number;
  term: 1 | 2;
  // The class at the time; the student's own record changes when they move up.
  branch: string;
  year: number;
  section: string;
  remarks: string;
  status: "draft" | "published";
  card?: ReportCardContent;
  publishedAt?: Date;
  publishedBy?: mongoose.Types.ObjectId;
}

const ReportCardSchema = new Schema<IReportCard>(
  {
    studentId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    academicYear: { type: Number, required: true },
    term: { type: Number, enum: [1, 2], required: true },
    branch: { type: String, required: true },
    year: { type: Number, required: true },
    section: { type: String, required: true },
    remarks: { type: String, default: "", maxlength: 500 },
    status: { type: String, enum: ["draft", "published"], default: "draft" },
    card: { type: Schema.Types.Mixed },
    publishedAt: { type: Date },
    publishedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

ReportCardSchema.index({ studentId: 1, academicYear: 1, term: 1 }, { unique: true });
ReportCardSchema.index({ academicYear: 1, term: 1, branch: 1, year: 1, section: 1 });

export default models.ReportCard ?? model<IReportCard>("ReportCard", ReportCardSchema);
