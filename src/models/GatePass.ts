import mongoose, { Schema, model, models } from "mongoose";
import { GATE_PASS_NOTE_MAX_LENGTH, GATE_PASS_REASON_MAX_LENGTH, GatePassStatus } from "@/lib/gatePass";

export interface IGatePassDecision {
  approved: boolean;
  userId: mongoose.Types.ObjectId;
  name: string;
  at: Date;
  note?: string; // required when rejecting: it's the reason the student sees
  parentConfirmed?: boolean; // mentor only: they spoke to the parent/guardian before approving
  skippedMentor?: boolean; // admin only: decided while it was still waiting for the mentor
}

// A student's request to leave campus on a given day, and — once approved — their gate pass.
export interface IGatePass {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId; // the student's User account
  // Copied when the request is made, so the history still reads correctly if the student is renamed or moved.
  rollNo: string;
  studentName: string;
  branch: string;
  year: number;
  section: string;
  date: string; // YYYY-MM-DD, college time
  leaveTime: string; // HH:mm, college time
  reason: string;
  status: GatePassStatus;
  // "admin_direct" = an emergency pass the admin issued without a request.
  source: "request" | "admin_direct";
  mentorUserId?: mongoose.Types.ObjectId;
  mentorName?: string;
  mentorDecision?: IGatePassDecision;
  adminDecision?: IGatePassDecision;
  cancelledAt?: Date;
  // Keys the rotating QR code. Never sent to the browser.
  qrSecret: string;
  createdAt: Date;
  updatedAt: Date;
}

const DecisionSchema = new Schema<IGatePassDecision>(
  {
    approved: { type: Boolean, required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    name: { type: String, required: true },
    at: { type: Date, required: true },
    note: { type: String, trim: true, maxlength: GATE_PASS_NOTE_MAX_LENGTH },
    parentConfirmed: { type: Boolean },
    skippedMentor: { type: Boolean },
  },
  { _id: false }
);

const GatePassSchema = new Schema<IGatePass>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    rollNo: { type: String, required: true },
    studentName: { type: String, required: true },
    branch: { type: String, required: true },
    year: { type: Number, required: true },
    section: { type: String, required: true },
    date: { type: String, required: true },
    leaveTime: { type: String, required: true },
    reason: { type: String, default: "", trim: true, maxlength: GATE_PASS_REASON_MAX_LENGTH },
    status: {
      type: String,
      enum: ["pending_mentor", "pending_admin", "approved", "rejected", "cancelled"],
      required: true,
    },
    source: { type: String, enum: ["request", "admin_direct"], default: "request" },
    mentorUserId: { type: Schema.Types.ObjectId, ref: "User" },
    mentorName: { type: String },
    mentorDecision: { type: DecisionSchema, default: undefined },
    adminDecision: { type: DecisionSchema, default: undefined },
    cancelledAt: { type: Date },
    qrSecret: { type: String, required: true, select: false },
  },
  { timestamps: true }
);

GatePassSchema.index({ userId: 1, date: -1 });
GatePassSchema.index({ status: 1, date: 1 });
GatePassSchema.index({ branch: 1, year: 1, section: 1, status: 1 });

export default models.GatePass ?? model<IGatePass>("GatePass", GatePassSchema);
