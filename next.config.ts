import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["web-push"],
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "trkmskpkpfmdfgvzpjbx.supabase.co",
      },
      {
        protocol: "https",
        hostname: "**.supabase.co",
      },
    ],
  },
};

export default nextConfig;
