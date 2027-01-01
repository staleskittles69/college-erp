// Browser error reporting. Errors only: no tracing and no session replay (replay would also record
// student data). Loaded on demand, so builds without NEXT_PUBLIC_SENTRY_DSN ship none of Sentry's code.
if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
  import("@sentry/nextjs")
    .then((Sentry) => Sentry.init({ dsn: process.env.NEXT_PUBLIC_SENTRY_DSN, tracesSampleRate: 0 }))
    .catch(() => {});
}
