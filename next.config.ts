import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";
const SUPABASE_HOST = "opigtrpgtyssktfybqqy.supabase.co";

/**
 * Content Security Policy: tells the browser which sources the site may load.
 * Even if someone managed to inject a script or an external image, the
 * browser would refuse to run or fetch it.
 *
 * 'unsafe-inline' scripts are needed because Next.js writes small inline
 * scripts to start each page. 'unsafe-eval' is only added for the local dev
 * server.
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: https://${SUPABASE_HOST}`,
  "font-src 'self' data:",
  `connect-src 'self' https://${SUPABASE_HOST} wss://${SUPABASE_HOST}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value:
      "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  ...(isDev
    ? []
    : [{ key: "Strict-Transport-Security", value: "max-age=31536000" }]),
];

// Private areas are never cached and never indexed by search engines.
const privateHeaders = [
  { key: "Cache-Control", value: "no-store" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
];

const nextConfig: NextConfig = {
  // Do not advertise the framework in every response.
  poweredByHeader: false,

  allowedDevOrigins: [
    "192.168.1.17",
  ],

  // Book cover uploads go through a server action. The default limit is 1 MB;
  // covers may be up to 5 MB.
  experimental: {
    serverActions: {
      bodySizeLimit: "6mb",
    },
  },

  images: {
    remotePatterns: [
      {
        // Only the public book-cover folder may be resized by the site.
        protocol: "https",
        hostname: SUPABASE_HOST,
        pathname: "/storage/v1/object/public/book-covers/**",
      },
    ],
  },

  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/admin/:path*", headers: privateHeaders },
      { source: "/staff/:path*", headers: privateHeaders },
      { source: "/agent/:path*", headers: privateHeaders },
      { source: "/auth/:path*", headers: privateHeaders },
      // The invoice desk's service worker must always be checked for updates.
      {
        source: "/clerk-sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }],
      },
      // The clerk's sign-in data endpoints are never cached.
      { source: "/api/clerk/:path*", headers: privateHeaders },
    ];
  },
};

export default nextConfig;
