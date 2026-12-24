import { ROLES } from "@/lib/authConfig";
import { route } from "@/server/http/route";
import { markAllRead } from "@/server/notifications/repository";

export const dynamic = "force-dynamic";

export const PATCH = route({ roles: ROLES }, async ({ auth }) => ({ success: true, modifiedCount: await markAllRead(auth.userId) }));
