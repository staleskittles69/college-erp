import Query, { IQuery } from "@/models/Query";

export type QueryStatus = "open" | "resolved" | "closed";

export function serializeQuery(query: IQuery) {
  return {
    _id: query._id.toString(),
    fromName: query.fromName,
    fromRole: query.fromRole,
    toRole: query.toRole,
    toName: query.toName,
    subject: query.subject,
    message: query.message,
    status: query.status,
    reply: query.reply ?? null,
    createdAt: query.createdAt,
  };
}

export function countOpenQueriesFor(teacherUserId: string) {
  return Query.countDocuments({ toRole: "teacher", toUserId: teacherUserId, status: "open" });
}

export async function findQueries(filter: Record<string, unknown>) {
  const queries = await Query.find(filter).sort({ createdAt: -1 }).lean<IQuery[]>();
  return queries.map(serializeQuery);
}

export function findQuery(id: string) {
  return Query.findById(id).lean<IQuery>();
}

export async function createQuery(fields: {
  fromUserId: string;
  fromName: string;
  fromRole: "student" | "teacher";
  toRole: "admin" | "teacher";
  toUserId?: string;
  toName: string;
  subject: string;
  message: string;
}) {
  return serializeQuery(await Query.create({ ...fields, status: "open" }));
}

export function setQueryStatus(id: string, status: QueryStatus, reply?: string) {
  return Query.findByIdAndUpdate(id, reply === undefined ? { status } : { status, reply }, { returnDocument: "after" }).lean<IQuery>();
}
