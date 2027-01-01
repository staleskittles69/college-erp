import Notice, { INotice } from "@/models/Notice";

export type NoticeAudience = "students" | "teachers" | "both";

export function serializeNotice(notice: INotice) {
  return {
    _id: String(notice._id),
    title: notice.title,
    body: notice.body,
    pinned: notice.pinned,
    audience: notice.audience ?? "students",
    targetBranch: notice.targetBranch ?? null,
    targetYear: notice.targetYear ?? null,
    createdAt: notice.createdAt,
    createdBy: notice.createdBy ? String(notice.createdBy) : null,
  };
}

export async function findNotices(filter: Record<string, unknown>, page: { skip: number; limit: number }) {
  const notices = await Notice.find(filter).sort({ pinned: -1, createdAt: -1 }).skip(page.skip).limit(page.limit).lean<INotice[]>();
  return notices.map(serializeNotice);
}

export function findNotice(id: string) {
  return Notice.findById(id).lean<INotice>();
}

export function createNotice(fields: {
  title: string;
  body: string;
  createdBy: string;
  pinned: boolean;
  audience: NoticeAudience;
  targetBranch: string | null;
  targetYear: number | null;
}) {
  return Notice.create(fields);
}

export function updateNotice(id: string, changes: Partial<Pick<INotice, "title" | "body" | "pinned">>) {
  return Notice.findByIdAndUpdate(id, changes, { returnDocument: "after", runValidators: true }).lean<INotice>();
}

export function deleteNotice(id: string) {
  return Notice.findByIdAndDelete(id).lean<INotice>();
}
