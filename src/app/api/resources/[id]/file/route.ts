import { route } from "@/server/http/route";
import { idParams } from "@/server/http/schemas";
import { openResourceFile } from "@/server/resources/service";

export const dynamic = "force-dynamic";

// The uploaded file itself, for people who can see the resource.
export const GET = route({ params: idParams }, ({ auth, params }) => openResourceFile(auth, params.id));
