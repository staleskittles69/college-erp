import mongoose, { Schema, model, models } from "mongoose";

// The teacher who mentors one class section (their "class teacher"). Students' gate pass requests go to them first.
export interface ISectionMentor {
  _id: mongoose.Types.ObjectId;
  branch: string;
  year: number;
  section: string; // e.g. "Section 1"
  teacherUserId: mongoose.Types.ObjectId; // the teacher's User account
  teacherName: string;
  createdAt: Date;
  updatedAt: Date;
}

const SectionMentorSchema = new Schema<ISectionMentor>(
  {
    branch: { type: String, required: true },
    year: { type: Number, required: true },
    section: { type: String, required: true },
    teacherUserId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    teacherName: { type: String, required: true },
  },
  { timestamps: true }
);

SectionMentorSchema.index({ branch: 1, year: 1, section: 1 }, { unique: true });
SectionMentorSchema.index({ teacherUserId: 1 });

export default models.SectionMentor ?? model<ISectionMentor>("SectionMentor", SectionMentorSchema);
