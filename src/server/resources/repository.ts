import Resource, { IResource } from "@/models/Resource";
import { toIdString } from "@/lib/utils";

export function serializeResource(resource: IResource) {
  return {
    _id: toIdString(resource._id),
    title: resource.title,
    subject: resource.subject,
    branch: resource.branch,
    year: resource.year,
    fileUrl: `/api/resources/${toIdString(resource._id)}/file`,
    fileName: resource.fileName,
    createdAt: resource.createdAt,
  };
}

export async function findResources(filter: { branch?: string; year?: number; uploadedBy?: string }) {
  const resources = await Resource.find(filter).sort({ createdAt: -1 }).lean<IResource[]>();
  return resources.map(serializeResource);
}

export async function createResource(fields: Omit<IResource, "_id" | "createdAt" | "updatedAt" | "uploadedBy"> & { uploadedBy: string }) {
  return serializeResource(await Resource.create(fields));
}

export function findResource(id: string) {
  return Resource.findById(id).lean<IResource>();
}

export function deleteResource(id: string) {
  return Resource.deleteOne({ _id: id });
}
