import { z } from "zod";

export const Gender = z.enum(["boys", "girls"], { error: "Choose Boys or Girls" });
export const Sharing = z.coerce.number().pipe(z.union([z.literal(2), z.literal(3)], { error: "Sharing must be 2 or 3" }));
export const Ac = z.boolean({ error: "Choose AC or Non-AC" });
