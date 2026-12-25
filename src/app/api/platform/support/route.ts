import { platformRoute } from "@/server/platform/route";
import { startVisit } from "@/server/platform/support";

export const dynamic = "force-dynamic";

// Called by our own /support page with the ticket from the control panel, not by the panel itself.
export const POST = platformRoute("support", (_body, { request, claims }) => startVisit(request, claims));
