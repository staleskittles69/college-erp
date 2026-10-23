import Query from "@/models/Query";

export function countOpenQueriesFor(teacherUserId: string) {
  return Query.countDocuments({ toRole: "teacher", toUserId: teacherUserId, status: "open" });
}
