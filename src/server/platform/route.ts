import { NextRequest, NextResponse } from "next/server";
import connectDB from "@/lib/db";
import { reportError } from "@/lib/reportError";
import { HttpError, notFound } from "@/server/http/errors";
import { PlatformAction, verifyInstruction } from "./instruction";
import { isConnected } from "./settings";

const MAX_BODY_LENGTH = 20_000;

interface PlatformContext {
  request: NextRequest;
  /** Everything the panel signed. */
  claims: Record<string, unknown>;
}

/**
 * Wraps the APIs the control panel calls. They have no user session, so they use this instead of
 * route(): the panel's signature is the login. They keep working while the site is paused, otherwise
 * the panel couldn't switch it back on. In a copy that isn't connected they don't exist (404).
 */
export function platformRoute(action: PlatformAction, handler: (body: unknown, context: PlatformContext) => Promise<unknown>) {
  return async (request: NextRequest) => {
    try {
      if (!isConnected()) throw notFound("Not found");
      const header = request.headers.get("authorization") ?? "";
      if (!header.startsWith("Bearer ")) throw new HttpError(401, "Instruction refused");

      const text = await request.text();
      if (text.length > MAX_BODY_LENGTH) throw new HttpError(413, "Too large");
      await connectDB();
      const claims = await verifyInstruction(header.slice(7), action, text);

      const result = await handler(text ? JSON.parse(text) : undefined, { request, claims });
      return result instanceof Response ? result : NextResponse.json(result);
    } catch (error) {
      if (error instanceof HttpError) return NextResponse.json({ error: error.message, ...error.extra }, { status: error.status });
      reportError(`${request.method} ${request.nextUrl.pathname}`, error);
      return NextResponse.json({ error: "Internal server error" }, { status: 500 });
    }
  };
}
