import { z } from "zod";
import { route } from "@/server/http/route";
import { WRONG_STAGE, classFitsBranch, yearOfStudy } from "@/server/http/schemas";
import { addResource, listResources } from "@/server/resources/service";

export const dynamic = "force-dynamic";

export const GET = route({}, ({ auth }) => listResources(auth));

const Body = z.object({
  title: z.string().trim().min(1),
  subject: z.string().trim().min(1),
  branch: z.string().trim().min(1),
  year: yearOfStudy(),
  fileUrl: z.string().min(1),
  fileName: z.string().min(1),
}).refine((body) => classFitsBranch(body.branch, body.year), { error: WRONG_STAGE });

export const POST = route(
  {
    roles: ["admin", "teacher"],
    limit: "request",
    body: Body,
    bodyError: "Missing required fields: title, subject, branch, year, fileUrl, fileName",
  },
  ({ auth, body }) => addResource(auth, body)
);
