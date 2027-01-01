import { z } from "zod";
import { publicRoute } from "@/server/http/route";
import { resetWithLink } from "@/server/auth/passwordReset";

export const dynamic = "force-dynamic";

const Body = z.object({ token: z.string().min(1).max(200), newPassword: z.string().min(1).max(128) });

export const POST = publicRoute({ body: Body, bodyError: "Enter a new password" }, ({ request, body }) =>
  resetWithLink(request, body.token, body.newPassword)
);
