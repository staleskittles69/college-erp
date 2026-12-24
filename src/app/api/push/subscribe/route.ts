import { ROLES } from "@/lib/authConfig";
import { z } from "zod";
import { route } from "@/server/http/route";
import { removeSubscription, saveSubscription } from "@/server/notifications/push";

export const dynamic = "force-dynamic";

const endpoint = z.string().url().max(1000).startsWith("https://");

const subscribeBody = z.object({
  endpoint,
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});

// Turns phone notifications on for this device (tied to the current login).
export const POST = route({ roles: ROLES, body: subscribeBody, bodyError: "Invalid push subscription" }, async ({ auth, body }) => {
  await saveSubscription(auth, body);
  return { success: true };
});

export const DELETE = route({ roles: ROLES, body: z.object({ endpoint }) }, async ({ auth, body }) => {
  await removeSubscription(auth.userId, body.endpoint);
  return { success: true };
});
