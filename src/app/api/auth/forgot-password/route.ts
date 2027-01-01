import { z } from "zod";
import { publicRoute } from "@/server/http/route";
import { requestReset } from "@/server/auth/passwordReset";

export const dynamic = "force-dynamic";

const Body = z.object({ identifier: z.string().trim().min(1).max(254) });

export const POST = publicRoute({ body: Body, bodyError: "Enter your roll number or email" }, ({ request, body }) =>
  requestReset(request, body.identifier)
);
