import type { MetadataRoute } from "next";

// Lets phones install the site like an app ("Add to Home Screen"): college logo as the
// icon, opens full-screen without the browser bar.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "NRI College ERP",
    short_name: "NRI ERP",
    description: "Student, Teacher & Admin portal for Dr. RVR Institute of Technology",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#ffffff",
    theme_color: "#EE6805",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
