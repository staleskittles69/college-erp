import { platformRoute } from "@/server/platform/route";
import { applyConfig } from "@/server/platform/service";

export const dynamic = "force-dynamic";

export const PUT = platformRoute("config", applyConfig);
