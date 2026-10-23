import { z } from "zod";
import { route } from "@/server/http/route";
import { myClasses } from "@/server/teachers/service";

export const dynamic = "force-dynamic";

export const GET = route({ roles: ["teacher"], query: z.object({ includeCovering: z.string().optional() }) }, ({ auth, query }) =>
  myClasses(auth.userId, query.includeCovering === "true")
);
