import { z } from "zod";
import { route } from "@/server/http/route";
import { objectId } from "@/server/http/schemas";
import { listConversations, startDirectConversation } from "@/server/messaging/service";

export const dynamic = "force-dynamic";

export const GET = route({ roles: ["admin", "teacher"] }, ({ auth }) => listConversations(auth));

export const POST = route(
  { roles: ["admin", "teacher"], limit: "chat", body: z.object({ recipientUserId: objectId("Invalid recipient") }), bodyError: "Invalid recipient" },
  ({ auth, body }) => startDirectConversation(auth, body.recipientUserId)
);
