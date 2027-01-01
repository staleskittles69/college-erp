import { z } from "zod";
import { route } from "@/server/http/route";
import { startUpload, storeOffline } from "@/server/uploads/storage";
import { deleteUploadIfUnused } from "@/server/uploads/cleanup";

export const dynamic = "force-dynamic";

// Checks the file's name and size, and returns { uploadUrl }: where the browser then PUTs the file itself.
// That answers with the { url } to save on a test or resource. See uploadFile() in lib/uploads.ts.
export const POST = route(
  {
    roles: ["teacher"],
    limit: "upload",
    body: z.object({ name: z.string().min(1).max(255), size: z.number().int().positive("This file is empty") }),
  },
  async ({ auth, body }) => startUpload(auth.userId, body)
);

// Stands in for the file store in the offline demo; answers 404 otherwise.
export const PUT = route(
  { roles: ["teacher"], query: z.object({ filename: z.string().regex(/^\d+-[A-Za-z0-9._-]+$/) }) },
  async ({ request, query }) => storeOffline(query.filename, await request.arrayBuffer())
);

// Discards a file the caller just uploaded when the save that should have used it failed.
// Only the uploader's own files, and only while nothing references them.
export const DELETE = route({ body: z.object({ url: z.string() }), bodyError: "Missing url" }, async ({ auth, body }) => {
  await deleteUploadIfUnused(body.url, auth.userId);
  return { success: true };
});
