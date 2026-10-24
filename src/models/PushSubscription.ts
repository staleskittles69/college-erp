import mongoose, { Schema, model, models } from "mongoose";

// One document per device that turned on phone notifications. Tied to the login session, so once
// that session ends (logout, expiry, password change) the device stops getting this user's pushes.
export interface IPushSubscription {
  _id: mongoose.Types.ObjectId;
  // The address the browser's push service gave us; unique per device + browser.
  endpoint: string;
  keys: { p256dh: string; auth: string };
  userId: mongoose.Types.ObjectId;
  sessionId: string;
  expiresAt: Date;
  createdAt: Date;
}

const PushSubscriptionSchema = new Schema<IPushSubscription>(
  {
    endpoint: { type: String, required: true, unique: true },
    keys: {
      p256dh: { type: String, required: true },
      auth: { type: String, required: true },
    },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    sessionId: { type: String, required: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

// MongoDB deletes each subscription when the session it belongs to would have expired.
PushSubscriptionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default models.PushSubscription ?? model<IPushSubscription>("PushSubscription", PushSubscriptionSchema);
