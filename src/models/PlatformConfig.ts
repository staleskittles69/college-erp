import { Schema, model, models } from "mongoose";

export const SITE_STATUSES = ["active", "viewOnly", "suspended"] as const;
export type SiteStatus = (typeof SITE_STATUSES)[number];

// The settings the control panel last sent to this copy. There is only ever one document, and none
// at all until the panel has sent something. See server/platform/settings.ts.
export interface IPlatformConfig {
  _id: string;
  /** Goes up by at least one with every change, so an older instruction can never undo a newer one. */
  version: number;
  plan: string;
  /** Modules on top of the plan. */
  added: string[];
  /** Modules left out of the plan. */
  removed: string[];
  status: SiteStatus;
  /** Shown to users while the site isn't active. */
  message: string;
  updatedAt: Date;
}

export const PLATFORM_CONFIG_ID = "current";

const PlatformConfigSchema = new Schema<IPlatformConfig>(
  {
    _id: { type: String, default: PLATFORM_CONFIG_ID },
    version: { type: Number, required: true },
    plan: { type: String, required: true },
    added: { type: [String], default: [] },
    removed: { type: [String], default: [] },
    status: { type: String, enum: SITE_STATUSES, default: "active" },
    message: { type: String, default: "" },
  },
  { timestamps: { createdAt: false, updatedAt: true } }
);

export default models.PlatformConfig ?? model<IPlatformConfig>("PlatformConfig", PlatformConfigSchema);
