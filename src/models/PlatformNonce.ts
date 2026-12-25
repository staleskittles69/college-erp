import { Schema, model, models } from "mongoose";

// IDs of control panel instructions that were already used, so a copied one can't be sent again.
// Each is kept well past the instruction's own expiry, then MongoDB deletes it.
interface IPlatformNonce {
  _id: string;
  expiresAt: Date;
}

const PlatformNonceSchema = new Schema<IPlatformNonce>({
  _id: { type: String, required: true },
  expiresAt: { type: Date, required: true },
});

PlatformNonceSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default models.PlatformNonce ?? model<IPlatformNonce>("PlatformNonce", PlatformNonceSchema);
