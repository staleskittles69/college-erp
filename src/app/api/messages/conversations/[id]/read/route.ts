import { route } from "@/server/http/route";
import { idParams } from "@/server/http/schemas";
import { markConversationRead } from "@/server/messaging/service";

export const dynamic = "force-dynamic";

export const PATCH = route({ roles: ["admin", "teacher"], params: idParams }, ({ auth, params }) => markConversationRead(auth, params.id));
