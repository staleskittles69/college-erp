import { z } from "zod";
import { route } from "@/server/http/route";
import { objectId } from "@/server/http/schemas";
import { removeSeries } from "@/server/tests/service";

export const dynamic = "force-dynamic";

// Deletes every test in a series (and their unused attachments).
export const DELETE = route({ roles: ["admin"], params: z.object({ seriesId: objectId() }) }, ({ auth, params }) =>
  removeSeries(auth, params.seriesId)
);
