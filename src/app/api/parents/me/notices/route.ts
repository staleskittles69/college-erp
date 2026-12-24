import { route } from "@/server/http/route";
import { childQuery } from "@/server/http/schemas";
import { requireChild } from "@/server/parents/service";
import { noticesForClass } from "@/server/notices/service";

export const dynamic = "force-dynamic";

export const GET = route({ roles: ["parent"], query: childQuery }, async ({ auth, query }) => {
  const child = await requireChild(auth.userId, query.child);
  return noticesForClass(child, { skip: 0, limit: 100 });
});
