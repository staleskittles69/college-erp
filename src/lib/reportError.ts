import * as Sentry from "@sentry/nextjs";

// Next.js uses thrown errors for control flow (redirect(), notFound(), "this route is dynamic").
// A catch block that swallows one of these hasn't hit a real failure, so don't report it.
function isNextControlFlow(error: unknown): boolean {
  const digest = (error as { digest?: unknown } | null)?.digest;
  return typeof digest === "string" && (digest === "DYNAMIC_SERVER_USAGE" || digest.startsWith("NEXT_"));
}

// For the catch blocks in API routes, which swallow the error to return a 500, so the
// framework never sees it. Still logs to the console (Vercel logs); also goes to Sentry when it's configured.
export function reportError(scope: string, error: unknown): void {
  console.error(`${scope}:`, error);
  if (isNextControlFlow(error)) return;
  Sentry.captureException(error, { tags: { scope } });
}
