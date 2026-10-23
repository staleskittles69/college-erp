import { z } from "zod";
import { route } from "@/server/http/route";
import { idParams } from "@/server/http/schemas";
import { ForumName } from "@/server/forums/schemas";
import { deleteForum, getForum, renameForum } from "@/server/forums/service";

export const dynamic = "force-dynamic";

export const GET = route({ params: idParams }, ({ params }) => getForum(params.id));

// The creator or an admin can rename.
export const PATCH = route({ params: idParams, body: z.object({ name: ForumName }) }, ({ auth, params, body }) =>
  renameForum(auth, params.id, body.name)
);

// The creator, a teacher or an admin can delete (with all its messages).
export const DELETE = route({ params: idParams }, ({ auth, params }) => deleteForum(auth, params.id));
