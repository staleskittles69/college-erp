import { route } from "@/server/http/route";
import { publishedCards } from "@/server/reportCards/repository";

export const dynamic = "force-dynamic";

export const GET = route({ roles: ["student"] }, ({ auth }) => publishedCards(auth.userId));
