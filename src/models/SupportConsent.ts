import { Schema, model, models } from "mongoose";

// The admin's permission for the ERP's support team to visit this site. At most one document, which
// MongoDB deletes when the permission runs out.
export interface ISupportConsent {
  _id: string;
  allowedFrom: Date;
  allowedUntil: Date;
  allowedByName: string;
}

export const SUPPORT_CONSENT_ID = "current";

const SupportConsentSchema = new Schema<ISupportConsent>({
  _id: { type: String, required: true },
  allowedFrom: { type: Date, required: true },
  allowedUntil: { type: Date, required: true },
  allowedByName: { type: String, required: true },
});
SupportConsentSchema.index({ allowedUntil: 1 }, { expireAfterSeconds: 0 });

export default models.SupportConsent ?? model<ISupportConsent>("SupportConsent", SupportConsentSchema);
