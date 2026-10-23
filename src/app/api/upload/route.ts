import { z } from "zod";
import { route } from "@/server/http/route";
import { badRequest } from "@/server/http/errors";
import { storeUpload } from "@/server/uploads/storage";
import { deleteUploadIfUnused } from "@/server/uploads/cleanup";

export const dynamic = "force-dynamic";

// multipart/form-data with a "file" field. Returns { url, fileName } to save on a test or resource.
export const POST = route({ roles: ["teacher"], limit: "upload" }, async ({ request, auth }) => {
  const formData = await request.formData().catch(() => null);
  const file = formData?.get("file");
  if (!(file instanceof File)) throw badRequest("No file provided");
  return storeUpload(auth.userId, file);
});

// Discards a file the caller just uploaded when the save that should have used it failed.
// Only the uploader's own files, and only while nothing references them.
export const DELETE = route({ body: z.object({ url: z.string() }), bodyError: "Missing url" }, async ({ auth, body }) => {
  await deleteUploadIfUnused(body.url, auth.userId);
  return { success: true };
});
