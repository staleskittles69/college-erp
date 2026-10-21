"use client";

import { useEffect } from "react";

// Replaces the root layout when it crashes, so it has to render its own <html> and <body>.
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
    import("@sentry/nextjs").then((Sentry) => Sentry.captureException(error)).catch(() => {});
  }, [error]);

  return (
    <html lang="en">
      <body style={{ fontFamily: "sans-serif", textAlign: "center", paddingTop: "20vh" }}>
        <h2>Something went wrong</h2>
        <p>Please try again. If it keeps happening, let the admin office know.</p>
        <button onClick={reset}>Try again</button>
      </body>
    </html>
  );
}
