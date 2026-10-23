import { z } from "zod";
import { route } from "@/server/http/route";
import { objectId } from "@/server/http/schemas";
import { deleteForumMessage } from "@/server/forums/service";

export const dynamic = "force-dynamic";

export const DELETE = route({ params: z.object({ id: z.string(), messageId: objectId() }) }, ({ auth, params }) =>
  deleteForumMessage(auth, params.messageId)
);
