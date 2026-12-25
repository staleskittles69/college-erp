import connectDB from "@/lib/db";
import { reportError } from "@/lib/reportError";
import PlatformConfig, { IPlatformConfig, PLATFORM_CONFIG_ID, SiteStatus } from "@/models/PlatformConfig";
import { BUILD_MODULES, EnabledModules, ModuleId, modulesFor } from "@/shared/modules";

// This copy's live settings: which modules are on, and whether the site is active. The control panel
// sends them and they're kept in our own database, so the site works even when the panel is down.
// A copy that isn't connected to a panel uses its build settings and never looks in the database.

export interface SiteSettings {
  /** 0 until the control panel has sent something. */
  version: number;
  modules: EnabledModules;
  status: SiteStatus;
  message: string;
}

/** How long each server keeps the settings before looking again, so the longest a change takes to apply. */
export const SETTINGS_CACHE_MS = 30_000;

const BUILD_SETTINGS: SiteSettings = { version: 0, modules: BUILD_MODULES, status: "active", message: "" };

let cached: { settings: SiteSettings; readAt: number } | null = null;

/** True when this copy is set up to take instructions from the control panel. */
export function isConnected(): boolean {
  return Boolean(process.env.PLATFORM_INSTITUTION_ID && process.env.PLATFORM_PUBLIC_KEY);
}

async function readSettings(): Promise<SiteSettings> {
  await connectDB();
  const config = await PlatformConfig.findById(PLATFORM_CONFIG_ID).lean<IPlatformConfig | null>();
  if (!config) return BUILD_SETTINGS;
  return { version: config.version, modules: modulesFor(config), status: config.status, message: config.message };
}

/**
 * The settings in force now. If the database can't be read it keeps using the last ones it saw, and
 * throws if there are none: guessing could switch on something that's meant to be off.
 */
export async function getSettings(): Promise<SiteSettings> {
  if (!isConnected()) return BUILD_SETTINGS;
  if (cached && Date.now() - cached.readAt < SETTINGS_CACHE_MS) return cached.settings;
  try {
    const settings = await readSettings();
    cached = { settings, readAt: Date.now() };
    return settings;
  } catch (error) {
    if (!cached) throw error;
    reportError("Reading the platform settings failed, using the last known ones", error);
    return cached.settings;
  }
}

/** Makes this server read the settings again on the next request. */
export function forgetSettings() {
  cached = null;
}

export async function moduleEnabled(id: ModuleId): Promise<boolean> {
  return (await getSettings()).modules.has(id);
}
