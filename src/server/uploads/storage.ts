import path from "path";
import { mkdir, writeFile } from "fs/promises";
import { put } from "@vercel/blob";
import { uploadPathname } from "@/lib/uploads";
import { badRequest } from "@/server/http/errors";

export const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const ALLOWED_EXTENSIONS = new Set([".pdf", ".doc", ".docx", ".ppt", ".pptx", ".xls", ".xlsx", ".jpg", ".jpeg", ".png", ".gif", ".txt"]);

/**
 * Stores a teacher's file under their own folder (see lib/uploads.ts) and returns its address. The store is
 * private, so that address opens nothing by itself: people read the file through serve.ts.
 * Vercel Blob in production; the local public/uploads folder when DEMO_OFFLINE=1.
 */
export async function storeUpload(userId: string, file: File): Promise<{ url: string; fileName: string }> {
  if (file.size > MAX_FILE_SIZE) throw badRequest("File exceeds the 10MB limit");
  if (!ALLOWED_EXTENSIONS.has(path.extname(file.name).toLowerCase())) throw badRequest("File type not allowed");

  const filename = `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;

  if (process.env.DEMO_OFFLINE === "1") {
    const dir = path.join(process.cwd(), "public", "uploads");
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, filename), Buffer.from(await file.arrayBuffer()));
    return { url: `/uploads/${filename}`, fileName: file.name };
  }

  const blob = await put(uploadPathname(userId, filename), file, { access: "private", contentType: file.type || undefined });
  return { url: blob.url, fileName: file.name };
}
