import { route } from "@/server/http/route";
import { idParams } from "@/server/http/schemas";
import { removeResource } from "@/server/resources/service";

export const dynamic = "force-dynamic";

// The uploader or an admin can delete; the file goes too once nothing else uses it.
export const DELETE = route({ params: idParams }, ({ auth, params }) => removeResource(auth, params.id));
