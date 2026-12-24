import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

/** Links one parent login to the children it may see. */
export interface IParent extends Document {
  userId: Types.ObjectId;
  phone?: string;
  /** User ids of the children. */
  children: Types.ObjectId[];
}

const ParentSchema = new Schema<IParent>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    phone: { type: String, trim: true },
    children: { type: [{ type: Schema.Types.ObjectId, ref: "User" }], default: [], index: true },
  },
  { timestamps: true },
);

const Parent: Model<IParent> = mongoose.models.Parent || mongoose.model<IParent>("Parent", ParentSchema);
export default Parent;
