import path from "path";
import { mkdir, writeFile } from "fs/promises";
import { issueSignedToken, presignUrl } from "@vercel/blob";
import { uploadPathname } from "@/lib/uploads";
import { badRequest, notFound } from "@/server/http/errors";

export const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const LINK_MINUTES = 15;
const ALLOWED_EXTENSIONS = new Set([".pdf", ".doc", ".docx", ".ppt", ".pptx", ".xls", ".xlsx", ".jpg", ".jpeg", ".png", ".gif", ".txt"]);

const offline = () => process.env.DEMO_OFFLINE === "1";

/**
 * Checks a teacher's file and returns the address their browser sends it to with a PUT. The file goes
 * straight to the store because Vercel refuses requests over 4.5MB. The address works for this one file
 * name in the teacher's own folder (see lib/uploads.ts), and the store itself enforces the size limit.
 * The store is private: people read the file through serve.ts.
 */
export async function startUpload(userId: string, file: { name: string; size: number }): Promise<{ uploadUrl: string }> {
  if (file.size > MAX_FILE_SIZE) throw badRequest("File exceeds the 10MB limit");
  if (!ALLOWED_EXTENSIONS.has(path.extname(file.name).toLowerCase())) throw badRequest("File type not allowed");

  const filename = `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
  if (offline()) return { uploadUrl: `/api/upload?filename=${filename}` };

  const scope = { pathname: uploadPathname(userId, filename), maximumSizeInBytes: MAX_FILE_SIZE, validUntil: Date.now() + LINK_MINUTES * 60 * 1000 };
  const token = await issueSignedToken({ ...scope, operations: ["put"] });
  const { presignedUrl } = await presignUrl(token, { ...scope, operation: "put", access: "private", addRandomSuffix: false, allowOverwrite: false });
  return { uploadUrl: presignedUrl };
}

/** Offline demo only (DEMO_OFFLINE=1): takes the file the real store would have taken, into public/uploads. */
export async function storeOffline(filename: string, content: ArrayBuffer): Promise<{ url: string }> {
  if (!offline()) throw notFound("Not found");
  if (content.byteLength > MAX_FILE_SIZE) throw badRequest("File exceeds the 10MB limit");
  if (!ALLOWED_EXTENSIONS.has(path.extname(filename).toLowerCase())) throw badRequest("File type not allowed");
  const dir = path.join(process.cwd(), "public", "uploads");
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, filename), Buffer.from(content));
  return { url: `/uploads/${filename}` };
}
