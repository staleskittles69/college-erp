import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import connectDB from "@/lib/db";
import { Auth, getAuth } from "@/server/auth/request";
import type { Role } from "@/lib/authConfig";
import { limitWrites, WriteLimitName } from "@/server/http/rateLimit";
import { reportError } from "@/lib/reportError";
import { isWrite, refusedByPause } from "@/server/platform/pause";
import { getSettings } from "@/server/platform/settings";
import { isPathEnabled } from "@/shared/modules";
import { HttpError } from "./errors";

type Schema = z.ZodType;
type Out<S> = S extends Schema ? z.output<S> : undefined;

interface RouteOptions<B, Q, P> {
  /** Roles allowed to call this. Omit to allow everyone except parents and accountants, who must always be named. */
  roles?: readonly Role[];
  /** Users who still have to change their password may call this (change-password, logout, me). */
  allowPendingPasswordChange?: boolean;
  body?: B;
  /** Shown instead of the schema's own message when the body doesn't match. */
  bodyError?: string;
  query?: Q;
  queryError?: string;
  params?: P;
  /**
   * A stricter per-user write limit (see WRITE_LIMITS) for endpoints people could spam.
   * Every write also counts against the generous "write" limit.
   */
  limit?: WriteLimitName;
}

export interface RouteContext<B, Q, P, A> {
  request: NextRequest;
  auth: A;
  body: B;
  query: Q;
  params: P;
}

type Handler<B, Q, P, A> = (ctx: RouteContext<B, Q, P, A>) => Promise<Response | unknown>;

/** Roles that must be named in `roles`. They see only a small part of the ERP, so a route nobody thought about stays closed. */
const NAMED_ONLY: readonly Role[] = ["parent", "accountant"];

const MODULE_OFF = "This feature isn't switched on for your institution";

function fail(status: number, error: string, extra: Record<string, unknown> = {}, headers?: Record<string, string>) {
  return NextResponse.json({ error, ...extra }, { status, headers });
}

function firstIssue(error: z.ZodError, fallback?: string) {
  return fallback ?? error.issues[0]?.message ?? "Invalid request";
}

async function readJson(request: NextRequest): Promise<{ ok: true; value: unknown } | { ok: false }> {
  const text = await request.text();
  if (!text.trim()) return { ok: true, value: {} };
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false };
  }
}

function makeRoute<A extends Auth | null>(requireSession: boolean) {
  return function <B extends Schema | undefined = undefined, Q extends Schema | undefined = undefined, P extends Schema | undefined = undefined>(
    options: RouteOptions<B, Q, P>,
    handler: Handler<Out<B>, Out<Q>, Out<P>, A>
  ) {
    return async (request: NextRequest, context?: { params?: Promise<Record<string, string | string[]>> }) => {
      try {
        let auth: Auth | null = null;
        if (requireSession) {
          auth = await getAuth(request, { allowPendingPasswordChange: options.allowPendingPasswordChange });
          if (!auth) return fail(401, "Unauthorized");
          const allowed = options.roles ? options.roles.includes(auth.role) : !NAMED_ONLY.includes(auth.role);
          if (!allowed) return fail(403, "Forbidden");
          if (auth.supportEndsAt && isWrite(request.method)) return fail(403, "Support visits are view only");
        }

        await connectDB();
        const settings = await getSettings();
        const path = request.nextUrl.pathname;
        const paused = refusedByPause(settings, request.method, path, auth);
        if (paused) return fail(403, paused);
        if (!isPathEnabled(settings.modules, path)) return fail(403, MODULE_OFF);

        if (auth && isWrite(request.method)) {
          const limited =
            (options.limit && (await limitWrites(options.limit, auth.userId))) || (await limitWrites("write", auth.userId));
          if (limited) return limited;
        }

        let params: unknown = (await context?.params) ?? {};
        if (options.params) {
          const parsed = options.params.safeParse(params);
          if (!parsed.success) return fail(400, firstIssue(parsed.error));
          params = parsed.data;
        }

        let query: unknown = undefined;
        if (options.query) {
          const parsed = options.query.safeParse(Object.fromEntries(request.nextUrl.searchParams));
          if (!parsed.success) return fail(400, firstIssue(parsed.error, options.queryError));
          query = parsed.data;
        }

        let body: unknown = undefined;
        if (options.body) {
          const json = await readJson(request);
          if (!json.ok) return fail(400, "Request body must be valid JSON");
          const parsed = options.body.safeParse(json.value);
          if (!parsed.success) return fail(400, firstIssue(parsed.error, options.bodyError));
          body = parsed.data;
        }

        const result = await handler({
          request,
          auth: auth as A,
          body: body as Out<B>,
          query: query as Out<Q>,
          params: params as Out<P>,
        });
        return result instanceof Response ? result : NextResponse.json(result ?? { success: true });
      } catch (error) {
        if (error instanceof HttpError) return fail(error.status, error.message, error.extra, error.headers);
        reportError(`${request.method} ${request.nextUrl.pathname}`, error);
        return fail(500, "Internal server error");
      }
    };
  };
}

/**
 * Wraps an App Router handler with everything every API route needs, in this order:
 * session check (401) → role check (403) → no changes during a support visit (403) → database connection → site not paused (403) → module switched on (403) → write rate limit (429) →
 * params / query / JSON body validation (400) → the handler → error mapping.
 *
 * The handler returns either a Response or plain data (sent as JSON with status 200), and can
 * throw HttpError (see ./errors) for any other status. Unexpected errors are reported and become
 * `{ error: "Internal server error" }` with status 500.
 */
export const route = makeRoute<Auth>(true);

/** route() without the session check, for logging in and forgotten passwords. `auth` is always null. */
export const publicRoute = makeRoute<null>(false);
