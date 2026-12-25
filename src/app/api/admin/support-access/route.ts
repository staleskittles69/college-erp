import { route } from "@/server/http/route";
import { allowSupport, describeConsent, withdrawSupport } from "@/server/platform/support";

export const dynamic = "force-dynamic";

export const GET = route({ roles: ["admin"] }, () => describeConsent());
export const POST = route({ roles: ["admin"] }, ({ auth }) => allowSupport(auth));
export const DELETE = route({ roles: ["admin"] }, ({ auth }) => withdrawSupport(auth));
