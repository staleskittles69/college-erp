import { route } from "@/server/http/route";
import { markAllRead } from "@/server/notifications/repository";

export const dynamic = "force-dynamic";

export const PATCH = route({}, async ({ auth }) => ({ success: true, modifiedCount: await markAllRead(auth.userId) }));
