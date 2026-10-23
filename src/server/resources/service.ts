import type { JwtPayload } from "@/lib/auth";
import { isOwnUploadUrl } from "@/lib/uploads";
import { findUserPlacement } from "@/server/students/repository";
import { deleteUploadIfUnused } from "@/server/uploads/cleanup";
import { badRequest, forbidden, notFound } from "@/server/http/errors";
import { createResource, deleteResource, findResource, findResources } from "./repository";

/** Students see their class's resources, teachers their own uploads, admins everything. */
export async function listResources(actor: JwtPayload) {
  if (actor.role === "student") {
    const placement = await findUserPlacement(actor.userId);
    if (!placement?.branch || !placement.year) return [];
    return findResources({ branch: placement.branch, year: placement.year });
  }
  return findResources(actor.role === "teacher" ? { uploadedBy: actor.userId } : {});
}

export async function addResource(
  actor: JwtPayload,
  input: { title: string; subject: string; branch: string; year: number; fileUrl: string; fileName: string }
) {
  // Only a file this user uploaded through /api/upload: the link is shown to students and deleted
  // along with the resource, so an arbitrary URL can't be allowed.
  if (!isOwnUploadUrl(input.fileUrl, actor.userId)) throw badRequest("Upload the file first, then add the resource");
  return createResource({ ...input, uploadedBy: actor.userId });
}

export async function removeResource(actor: JwtPayload, id: string) {
  const resource = await findResource(id);
  if (!resource) throw notFound("Resource not found");
  if (resource.uploadedBy.toString() !== actor.userId && actor.role !== "admin") throw forbidden();
  await deleteResource(id);
  await deleteUploadIfUnused(resource.fileUrl, resource.uploadedBy.toString());
  return { success: true };
}
