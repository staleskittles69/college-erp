import { ROLES } from "@/lib/authConfig";
import { NextResponse } from "next/server";
import { z } from "zod";
import { route } from "@/server/http/route";
import { changePassword } from "@/server/auth/service";
import { startSession } from "@/server/auth/sessions";

export const dynamic = "force-dynamic";

const Body = z.object({ currentPassword: z.string().min(1), newPassword: z.string().min(1) });

export const POST = route(
  { roles: ROLES, allowPendingPasswordChange: true, body: Body, bodyError: "Both fields are required" },
  async ({ request, auth, body }) => {
    const user = await changePassword(request, auth, body.currentPassword, body.newPassword);
    // Every session was ended; give this device a fresh one (without the "must change password" flag).
    const response = NextResponse.json({ message: "Password changed successfully" });
    await startSession(user, request, response);
    return response;
  }
);
