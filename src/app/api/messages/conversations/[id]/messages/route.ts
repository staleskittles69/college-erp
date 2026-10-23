import { z } from "zod";
import { route } from "@/server/http/route";
import { idParams } from "@/server/http/schemas";
import { MAX_MESSAGE_LENGTH, listMessages, sendMessage } from "@/server/messaging/service";

export const dynamic = "force-dynamic";

export const GET = route({ roles: ["admin", "teacher"], params: idParams }, ({ auth, params }) => listMessages(auth, params.id));

const Body = z.object({
  text: z
    .string("Message text is required")
    .trim()
    .min(1, "Message text is required")
    .max(MAX_MESSAGE_LENGTH, "Message is too long"),
});

export const POST = route({ roles: ["admin", "teacher"], limit: "chat", params: idParams, body: Body }, ({ auth, params, body }) =>
  sendMessage(auth, params.id, body.text)
);
