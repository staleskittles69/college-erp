import { NextRequest, NextResponse } from "next/server";
import connectDB from "@/lib/db";
import { verifyToken } from "@/lib/jwt";
import { getToken } from "@/server/auth/request";
import { clearAuthCookie, endSession } from "@/server/auth/sessions";
import { logAuthEvent } from "@/server/auth/events";
import { logVisitEnd } from "@/server/platform/support";
import { reportError } from "@/lib/reportError";

export const dynamic = "force-dynamic";

// Not wrapped in route(): logging out must always clear the cookie, even when the session is
// already gone or the database is down, so it never answers 401 or 500.
export async function POST(request: NextRequest) {
  const response = NextResponse.json({ success: true });
  clearAuthCookie(response);

  // Delete the session on the server too, so a copy of the cookie stops working.
  const token = getToken(request);
  const claims = token ? await verifyToken(token) : null;
  if (claims) {
    try {
      await connectDB();
      const session = await endSession(claims.sid);
      if (session?.support) await logVisitEnd();
      else await logAuthEvent(request, { type: "logout", userId: claims.userId, role: claims.role });
    } catch (error) {
      reportError("Logout session cleanup failed", error);
    }
  }

  return response;
}
