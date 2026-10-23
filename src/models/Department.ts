import mongoose, { Schema, model, models } from "mongoose";

export interface IDepartment {
  _id: mongoose.Types.ObjectId;
  slug: string;
  name: string;
  label: string;
  color: string;
  /** 3-letter code used in roll numbers (ME → "MEC"). Older documents may not have it; see branchCode(). */
  rollCode?: string;
}

const DepartmentSchema = new Schema<IDepartment>({
  slug: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  label: { type: String, required: true },
  color: { type: String, required: true },
  rollCode: { type: String, uppercase: true, trim: true },
});

export default models.Department ?? model<IDepartment>("Department", DepartmentSchema);
