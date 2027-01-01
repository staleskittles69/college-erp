// Files uploaded through /api/upload are stored under a folder named after the uploader's user id,
// so a saved link can be checked: it must be one of our uploads (not a javascript: or outside link),
// and for deletes, it must be the uploader's own file.

// New files go to a private store. Files from before that are in a public one.
const PRIVATE_HOST_SUFFIX = ".private.blob.vercel-storage.com";
const PUBLIC_HOST_SUFFIX = ".public.blob.vercel-storage.com";

// Exactly what storeUpload() creates (the folder is missing on very old files).
const UPLOAD_PATH = /^\/uploads\/([a-f0-9]{24}\/)?[A-Za-z0-9._-]+$/;

export function uploadPathname(userId: string, filename: string): string {
  return `uploads/${userId}/${filename}`;
}

const UPLOAD_FAILED = "File upload failed. Try again.";

const isPrivateHost = (hostname: string) => hostname.endsWith(PRIVATE_HOST_SUFFIX);

/** The file's path inside our own private store, or null if it isn't a private upload. */
export function privatePathname(url: string): string | null {
  const pathname = blobPathname(url);
  return pathname && !url.startsWith("/") && isPrivateHost(new URL(url).hostname) ? pathname.slice(1) : null;
}

function blobPathname(url: string): string | null {
  // Offline demo (DEMO_OFFLINE=1) keeps uploads on local disk under /uploads/.
  if (process.env.DEMO_OFFLINE === "1" && url.startsWith("/uploads/")) return url;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || !(isPrivateHost(parsed.hostname) || parsed.hostname.endsWith(PUBLIC_HOST_SUFFIX))) return null;
    return UPLOAD_PATH.test(parsed.pathname) ? parsed.pathname : null;
  } catch {
    return null;
  }
}

/** True for a link to a file uploaded through /api/upload (by anyone). */
export function isUploadUrl(url: unknown): url is string {
  if (typeof url !== "string") return false;
  return blobPathname(url) !== null;
}

/** True for a link to a file this user uploaded through /api/upload. */
export function isOwnUploadUrl(url: unknown, userId: string): url is string {
  if (!isUploadUrl(url)) return false;
  if (process.env.DEMO_OFFLINE === "1" && url.startsWith("/uploads/")) return true;
  return blobPathname(url)!.startsWith(`/${uploadPathname(userId, "")}`);
}

/** Client-side: uploads a file and returns its address to save. Throws an Error whose message can be shown. */
export async function uploadFile(file: File): Promise<{ url: string; fileName: string }> {
  const started = await fetch("/api/upload", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: file.name, size: file.size }),
  });
  const { uploadUrl, error } = await started.json().catch(() => ({}));
  if (!started.ok || !uploadUrl) throw new Error(error ?? UPLOAD_FAILED);

  const sent = await fetch(uploadUrl, { method: "PUT", body: file }).catch(() => null);
  const { url } = sent?.ok ? await sent.json().catch(() => ({})) : {};
  if (!url) throw new Error(UPLOAD_FAILED);
  return { url, fileName: file.name };
}

/** Client-side: throws away a just-uploaded file whose save failed, so it doesn't sit in storage unused. */
export function discardUpload(url: string): void {
  fetch("/api/upload", {
    method: "DELETE",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  }).catch(() => {});
}
