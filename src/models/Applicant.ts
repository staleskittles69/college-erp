import mongoose, { Schema, model, models } from "mongoose";
import { RELATIONS, STATUS_LABELS, type ApplicantDetails, type ApplicantStatus } from "@/lib/admissions";

// Schools: a child whose family has asked about a place, up to the day they're admitted.
export interface IApplicant extends ApplicantDetails {
  _id: mongoose.Types.ObjectId;
  status: ApplicantStatus;
  documents: string[];
  notes: { text: string; by: string; at: Date }[];
  studentUserId?: mongoose.Types.ObjectId;
  section?: string;
  createdAt: Date;
}

const text = { type: String, default: "" };
const ApplicantSchema = new Schema<IApplicant>(
  {
    name: { type: String, required: true },
    dob: text,
    gender: text,
    branch: { type: String, required: true },
    year: { type: Number, required: true },
    academicYear: { type: Number, required: true },
    previousSchool: text,
    relation: { type: String, enum: RELATIONS, required: true },
    parentName: { type: String, required: true },
    parentPhone: { type: String, required: true },
    parentEmail: text,
    address: text,
    status: { type: String, enum: Object.keys(STATUS_LABELS), default: "enquiry" },
    documents: { type: [String], default: [] },
    notes: { type: [{ _id: false, text: String, by: String, at: Date }], default: [] },
    studentUserId: { type: Schema.Types.ObjectId, ref: "User" },
    section: { type: String },
  },
  { timestamps: true },
);
ApplicantSchema.index({ academicYear: -1, createdAt: -1 });

export default models.Applicant ?? model<IApplicant>("Applicant", ApplicantSchema);
