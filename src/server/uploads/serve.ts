import path from "path";
import { readFile } from "fs/promises";
import { get } from "@vercel/blob";
import { isUploadUrl, privatePathname } from "@/lib/uploads";
import { notFound } from "@/server/http/errors";

// The type comes from the file's ending, never from what the uploader's browser claimed: these files are
// served from the ERP's own address, where a file posing as a web page could act as whoever opens it.
const OPENS_IN_BROWSER: Record<string, string> = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".txt": "text/plain; charset=utf-8",
};

async function read(url: string): Promise<BodyInit | null> {
  if (process.env.DEMO_OFFLINE === "1" && url.startsWith("/uploads/")) {
    const file = await readFile(path.join(process.cwd(), "public", "uploads", path.basename(url))).catch(() => null);
    return file && new Uint8Array(file);
  }
  const pathname = privatePathname(url);
  // By path, not by address, so our key is only ever used on our own store.
  if (pathname) return (await get(pathname, { access: "private" }))?.stream ?? null;
  const response = await fetch(url, { redirect: "error" });
  return response.ok ? response.body : null;
}

/** Sends an uploaded file. The caller must already have checked that this person may see it. */
export async function sendUpload(url: string | null | undefined, fileName: string | null | undefined): Promise<Response> {
  const body = isUploadUrl(url) ? await read(url) : null;
  if (!body || !url) throw notFound("File not found");

  const type = OPENS_IN_BROWSER[path.extname(url).toLowerCase()];
  const name = encodeURIComponent(fileName || path.basename(url)).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  return new Response(body, {
    headers: {
      "Content-Type": type ?? "application/octet-stream",
      "Content-Disposition": `${type ? "inline" : "attachment"}; filename*=UTF-8''${name}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
