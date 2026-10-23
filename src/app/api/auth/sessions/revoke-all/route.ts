import { route } from "@/server/http/route";
import { endAllSessions } from "@/server/auth/sessions";
import { logAuthEvent } from "@/server/auth/events";

export const dynamic = "force-dynamic";

// "Sign out of all other devices" — ends every login for this user except the current one.
export const POST = route({}, async ({ request, auth }) => {
  const ended = await endAllSessions(auth.userId, auth.sid);
  await logAuthEvent(request, {
    type: "sessions_revoked",
    userId: auth.userId,
    role: auth.role,
    detail: `${ended} other session${ended === 1 ? "" : "s"} ended`,
  });
  return { ended };
});
