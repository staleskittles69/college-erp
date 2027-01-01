import type { Metadata, Viewport } from "next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { Analytics } from "@vercel/analytics/next";
import "@fontsource/poppins/400.css";
import "@fontsource/poppins/500.css";
import "@fontsource/poppins/600.css";
import "@fontsource/poppins/700.css";
import "./globals.css";
import { BRAND } from "@/shared/branding";

const isOffline = process.env.DEMO_OFFLINE === "1";

export const metadata: Metadata = {
  title: BRAND.name,
  description: `${BRAND.name} - Admin, Teacher & Student portals`,
  // iPhones ignore the web manifest's icon and full-screen settings, so they need these.
  appleWebApp: { capable: true, title: BRAND.shortName, statusBarStyle: "default" },
  icons: { apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  themeColor: "#EE6805",
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased min-h-screen bg-gray-50">
        {/* Catch the browser's "can install" event early, before the Install button has loaded. */}
        <script
          dangerouslySetInnerHTML={{
            __html: "window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__installPrompt=e;});",
          }}
        />
        {children}
        {!isOffline && <SpeedInsights />}
        {!isOffline && <Analytics />}
      </body>
    </html>
  );
}
