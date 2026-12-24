import { ROLES } from "@/lib/authConfig";
import { route } from "@/server/http/route";
import { endAllSessions } from "@/server/auth/sessions";
import { refuseIfDemoUser } from "@/server/auth/demo";
import { logAuthEvent } from "@/server/auth/events";

export const dynamic = "force-dynamic";

// "Sign out of all other devices" — ends every login for this user except the current one.
export const POST = route({ roles: ROLES }, async ({ request, auth }) => {
  // Everyone trying the demo shares its logins, so this would sign out the other visitors.
  await refuseIfDemoUser(auth.userId);
  const ended = await endAllSessions(auth.userId, auth.sid);
  await logAuthEvent(request, {
    type: "sessions_revoked",
    userId: auth.userId,
    role: auth.role,
    detail: `${ended} other session${ended === 1 ? "" : "s"} ended`,
  });
  return { ended };
});
