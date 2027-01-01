import { z } from "zod";
import AuditLog from "@/models/AuditLog";
import AuthEvent from "@/models/AuthEvent";
import PlatformConfig, { IPlatformConfig, PLATFORM_CONFIG_ID, SITE_STATUSES, SiteStatus } from "@/models/PlatformConfig";
import User from "@/models/User";
import { badRequest, HttpError } from "@/server/http/errors";
import { INSTITUTION_TYPE } from "@/shared/institution";
import { BUILD_MODULES, EnabledModules, MODULE_IDS, MODULES, ModuleId, modulesFor, PLAN_NAMES, PlanName, PLANS } from "@/shared/modules";
import { forgetSettings } from "./settings";
import { currentConsent } from "./support";

/** Goes up when the panel would need to talk to this copy differently. */
export const PLATFORM_API_VERSION = 1;

const ACTIVE_DAYS = 7;

const moduleList = z.array(z.enum(MODULE_IDS as [ModuleId, ...ModuleId[]])).max(MODULE_IDS.length);

export const configSchema = z
  .strictObject({
    version: z.number().int().positive(),
    plan: z.enum(PLAN_NAMES as [PlanName, ...PlanName[]]),
    added: moduleList,
    removed: moduleList,
    status: z.enum(SITE_STATUSES),
    message: z.string().trim().max(500),
  })
  .refine((config) => !config.added.some((id) => config.removed.includes(id)), "A module can't be both added and removed");

type ConfigInput = z.output<typeof configSchema>;

const readConfig = () => PlatformConfig.findById(PLATFORM_CONFIG_ID).lean<IPlatformConfig | null>();

/** Counts only. No names or records ever go to the control panel. */
async function totals() {
  const since = new Date(Date.now() - ACTIVE_DAYS * 24 * 60 * 60 * 1000);
  const [students, teachers, parents, admins, activeUsers] = await Promise.all([
    User.countDocuments({ role: "student" }),
    User.countDocuments({ role: "teacher" }),
    User.countDocuments({ role: "parent" }),
    User.countDocuments({ role: "admin" }),
    AuthEvent.distinct("userId", { type: "login", createdAt: { $gte: since } }),
  ]);
  return { students, teachers, parents, admins, activeUsers: activeUsers.length };
}

function describe(config: IPlatformConfig | null) {
  const enabled = [...(config ? modulesFor(config) : BUILD_MODULES)];
  if (!config) return { version: 0, plan: null, added: [], removed: [], status: "active" as SiteStatus, message: "", enabled };
  const { version, plan, added, removed, status, message } = config;
  return { version, plan, added, removed, status, message, enabled };
}

export async function siteStatus() {
  const [config, counts, consent] = await Promise.all([readConfig(), totals(), currentConsent()]);
  return {
    apiVersion: PLATFORM_API_VERSION,
    appVersion: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "local",
    institutionType: INSTITUTION_TYPE,
    // The panel shows this list, so it never needs its own copy.
    catalogue: {
      modules: MODULE_IDS.map((id) => ({
        id,
        label: MODULES[id].label,
        schoolOnly: "schoolOnly" in MODULES[id],
        pages: MODULES[id].paths.filter((path) => !path.startsWith("/api/")),
      })),
      plans: PLANS,
    },
    settings: describe(config),
    totals: counts,
    support: { allowedUntil: consent?.allowedUntil.toISOString() ?? null },
  };
}

const STATUS_LABELS: Record<SiteStatus, string> = { active: "Active", viewOnly: "View only", suspended: "Suspended" };

/** One sentence per difference, for the institution's own audit log. */
function describeChange(before: { modules: EnabledModules; status: SiteStatus }, after: { modules: EnabledModules; status: SiteStatus }): string {
  const labels = (ids: ModuleId[]) => ids.map((id) => MODULES[id].label).join(", ");
  const on = MODULE_IDS.filter((id) => after.modules.has(id) && !before.modules.has(id));
  const off = MODULE_IDS.filter((id) => before.modules.has(id) && !after.modules.has(id));
  return [
    on.length && `Switched on: ${labels(on)}.`,
    off.length && `Switched off: ${labels(off)}.`,
    before.status !== after.status && `Site status changed from ${STATUS_LABELS[before.status]} to ${STATUS_LABELS[after.status]}.`,
  ]
    .filter(Boolean)
    .join(" ");
}

const sameConfig = (a: IPlatformConfig, b: ConfigInput) =>
  a.version === b.version &&
  a.plan === b.plan &&
  a.status === b.status &&
  a.message === b.message &&
  [...a.added].sort().join() === [...b.added].sort().join() &&
  [...a.removed].sort().join() === [...b.removed].sort().join();

/**
 * Saves new settings from the panel. Only a higher version is accepted, so instructions that arrive
 * out of order can't undo a newer one. Sending the current settings again is fine and changes nothing.
 */
export async function applyConfig(input: unknown) {
  const parsed = configSchema.safeParse(input);
  if (!parsed.success) throw badRequest(parsed.error.issues[0]?.message ?? "Invalid settings");
  const config = parsed.data;

  let before: IPlatformConfig | null;
  try {
    // With an equal or newer version saved, the filter misses and the upsert hits the existing _id.
    before = await PlatformConfig.findOneAndUpdate(
      { _id: PLATFORM_CONFIG_ID, version: { $lt: config.version } },
      { $set: config },
      { upsert: true, returnDocument: "before" }
    ).lean<IPlatformConfig | null>();
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
    const current = await readConfig();
    if (current && sameConfig(current, config)) return { settings: describe(current) };
    throw new HttpError(409, "This site already has newer settings", { currentVersion: current?.version });
  }
  forgetSettings();

  const description = describeChange(
    { modules: before ? modulesFor(before) : BUILD_MODULES, status: before?.status ?? "active" },
    { modules: modulesFor(config), status: config.status }
  );
  await AuditLog.create({
    actorName: "Control panel",
    actorRole: "platform",
    action: "update",
    entityType: "Site settings",
    description: description || "Site settings updated.",
  });
  return { settings: describe(await readConfig()) };
}
