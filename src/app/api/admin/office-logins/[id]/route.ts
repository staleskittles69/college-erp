import { route } from "@/server/http/route";
import { idParams } from "@/server/http/schemas";
import { removeOfficeLogin } from "@/server/officeLogins/service";

export const dynamic = "force-dynamic";

export const DELETE = route({ roles: ["admin"], params: idParams }, ({ auth, params }) => removeOfficeLogin(auth, params.id));
