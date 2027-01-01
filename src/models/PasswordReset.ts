import mongoose, { Schema, model, models } from "mongoose";

// An emailed password reset link. Only a hash of the link's secret is stored, so a copy of the
// database can't be used to reset anyone's password.
export interface IPasswordReset {
  _id: mongoose.Types.ObjectId;
  tokenHash: string;
  userId: mongoose.Types.ObjectId;
  /** Fingerprint of the email and password when the link was sent. If either has changed since, the link is dead. */
  accountHash: string;
  expiresAt: Date;
}

const PasswordResetSchema = new Schema<IPasswordReset>({
  tokenHash: { type: String, required: true, unique: true },
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  accountHash: { type: String, required: true },
  expiresAt: { type: Date, required: true },
});

PasswordResetSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default models.PasswordReset ?? model<IPasswordReset>("PasswordReset", PasswordResetSchema);
