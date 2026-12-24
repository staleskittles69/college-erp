import { ROLES } from "@/lib/authConfig";
import { route } from "@/server/http/route";
import { idParams } from "@/server/http/schemas";
import { notFound } from "@/server/http/errors";
import { markRead } from "@/server/notifications/repository";

export const dynamic = "force-dynamic";

export const PATCH = route({ roles: ROLES, params: idParams }, async ({ auth, params }) => {
  if (!(await markRead(auth.userId, params.id))) throw notFound("Notification not found");
  return { success: true };
});
