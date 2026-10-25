const { withSentryConfig } = require("@sentry/nextjs/config");

/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: { instrumentationHook: true },
  // Turns off the built-in image resizer (/_next/image), which has unpatched remote-code-execution
  // holes in Next 14. Only two small logos use next/image, so they're just served as-is.
  images: { unoptimized: true },
  // Pages that moved. Permanent, so bookmarks and links in older notifications keep working.
  async redirects() {
    return [
      { source: "/admin/permissions", destination: "/admin/gate-passes", permanent: true },
      { source: "/student/messages", destination: "/student/queries", permanent: true },
      { source: "/admin/features/attendance", destination: "/admin/attendance", permanent: true },
      { source: "/admin/features/:page(students|timetable|announcements|marks)", destination: "/admin/:page", permanent: true },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        ],
      },
    ];
  },
};

// Only wrap with Sentry when it's configured, so builds without a DSN ship none of its client code.
module.exports = process.env.NEXT_PUBLIC_SENTRY_DSN
  ? withSentryConfig(nextConfig, { silent: true, telemetry: false })
  : nextConfig;
