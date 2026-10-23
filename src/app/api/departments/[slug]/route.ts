import { z } from "zod";
import { route } from "@/server/http/route";
import { removeDepartment } from "@/server/departments/service";

export const dynamic = "force-dynamic";

export const DELETE = route({ roles: ["admin"], params: z.object({ slug: z.string().min(1) }) }, ({ auth, params }) =>
  removeDepartment(auth, params.slug)
);
