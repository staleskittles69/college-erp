import mongoose from "mongoose";
import { z } from "zod";
import { route } from "@/server/http/route";
import { idParams } from "@/server/http/schemas";
import { ForumMessageText } from "@/server/forums/schemas";
import { listForumMessages, postForumMessage } from "@/server/forums/service";

export const dynamic = "force-dynamic";

export const GET = route({ params: idParams }, ({ params }) => listForumMessages(params.id));

const Body = z.object({
  text: ForumMessageText,
  // Candidate teacher ids for @mentions; anything that isn't an id is ignored.
  mentionedUserIds: z
    .array(z.unknown())
    .optional()
    .transform((ids) => (ids ?? []).filter((id): id is string => typeof id === "string" && mongoose.Types.ObjectId.isValid(id))),
});

export const POST = route({ roles: ["student", "teacher"], limit: "chat", params: idParams, body: Body }, ({ auth, params, body }) =>
  postForumMessage(auth, params.id, body.text, body.mentionedUserIds)
);
