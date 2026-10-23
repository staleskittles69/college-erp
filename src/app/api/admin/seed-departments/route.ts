import { route } from "@/server/http/route";
import { seedDefaultDepartments } from "@/server/departments/repository";

export const dynamic = "force-dynamic";

// Adds any of the default departments (shared/departments.ts) that are missing.
export const POST = route({ roles: ["admin"] }, async () => ({ added: await seedDefaultDepartments() }));
