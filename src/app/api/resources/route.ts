import { z } from "zod";
import { route } from "@/server/http/route";
import { addResource, listResources } from "@/server/resources/service";

export const dynamic = "force-dynamic";

export const GET = route({}, ({ auth }) => listResources(auth));

const Body = z.object({
  title: z.string().trim().min(1),
  subject: z.string().trim().min(1),
  branch: z.string().trim().min(1),
  year: z.coerce.number().int().min(1).max(4),
  fileUrl: z.string().min(1),
  fileName: z.string().min(1),
});

export const POST = route(
  {
    roles: ["admin", "teacher"],
    limit: "request",
    body: Body,
    bodyError: "Missing required fields: title, subject, branch, year, fileUrl, fileName",
  },
  ({ auth, body }) => addResource(auth, body)
);
