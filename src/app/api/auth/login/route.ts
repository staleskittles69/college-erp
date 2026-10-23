import { NextResponse } from "next/server";
import { z } from "zod";
import { publicRoute } from "@/server/http/route";
import { authenticate } from "@/server/auth/service";
import { startSession } from "@/server/auth/sessions";
import { logAuthEvent } from "@/server/auth/events";

export const dynamic = "force-dynamic";

const LoginBody = z.object({ email: z.string().trim().min(1), password: z.string().min(1) });

export const POST = publicRoute(
  { body: LoginBody, bodyError: "Roll number/email and password are required" },
  async ({ request, body }) => {
    const user = await authenticate(request, body.email, body.password);

    const response = NextResponse.json({
      user: { id: user._id.toString(), name: user.name, role: user.role },
      mustChangePassword: Boolean(user.mustChangePassword),
    });
    await startSession(user, request, response);
    await logAuthEvent(request, { type: "login", userId: user._id.toString(), userName: user.name, role: user.role });
    return response;
  }
);
