import mongoose, { Schema, model, models } from "mongoose";

// Someone who forgot their password and can't be emailed a link (every student). An admin resets it for them.
export interface IPasswordRequest {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  requestedAt: Date;
}

const KEEP_SECONDS = 14 * 24 * 60 * 60;

const PasswordRequestSchema = new Schema<IPasswordRequest>({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
  requestedAt: { type: Date, required: true },
});

PasswordRequestSchema.index({ requestedAt: 1 }, { expireAfterSeconds: KEEP_SECONDS });

export default models.PasswordRequest ?? model<IPasswordRequest>("PasswordRequest", PasswordRequestSchema);
