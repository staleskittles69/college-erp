import { route } from "@/server/http/route";
import { bellFor } from "@/server/notifications/repository";

export const dynamic = "force-dynamic";

export const GET = route({}, ({ auth }) => bellFor(auth.userId));
