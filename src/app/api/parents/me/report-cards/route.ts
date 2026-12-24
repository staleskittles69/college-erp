import { route } from "@/server/http/route";
import { childQuery } from "@/server/http/schemas";
import { requireChild } from "@/server/parents/service";
import { publishedCards } from "@/server/reportCards/repository";

export const dynamic = "force-dynamic";

export const GET = route({ roles: ["parent"], query: childQuery }, async ({ auth, query }) => {
  await requireChild(auth.userId, query.child);
  return publishedCards(query.child);
});
