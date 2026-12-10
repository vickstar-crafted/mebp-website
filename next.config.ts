import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
        protocol: "https",
        hostname: "opigtrpgtyssktfybqqy.supabase.co",
      },
    ],
  },
};

export default nextConfig;
