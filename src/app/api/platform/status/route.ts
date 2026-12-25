import { platformRoute } from "@/server/platform/route";
import { siteStatus } from "@/server/platform/service";

export const dynamic = "force-dynamic";

export const GET = platformRoute("status", siteStatus);
