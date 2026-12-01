import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  typedRoutes: true,
  experimental: {
    optimizePackageImports: ["lucide-react"]
  },
  async rewrites() {
    return [
      {
        source: "/api/v1/integrations/c3/:path*",
        destination: "/api/v1/integrations/3c/:path*"
      }
    ];
  }
};

export default nextConfig;
