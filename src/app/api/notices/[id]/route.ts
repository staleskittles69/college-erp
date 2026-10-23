import { z } from "zod";
import { route } from "@/server/http/route";
import { idParams } from "@/server/http/schemas";
import { editNotice, removeNotice } from "@/server/notices/service";

export const dynamic = "force-dynamic";

const Body = z.object({
  title: z.string().trim().min(1).optional(),
  body: z.string().trim().min(1).optional(),
  pinned: z.unknown().optional().transform((pinned) => (pinned === undefined ? undefined : Boolean(pinned))),
});

export const PATCH = route({ roles: ["admin", "teacher"], params: idParams, body: Body }, ({ auth, params, body }) =>
  editNotice(auth, params.id, body)
);

export const DELETE = route({ roles: ["admin", "teacher"], params: idParams }, ({ auth, params }) => removeNotice(auth, params.id));
