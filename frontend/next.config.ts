import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.TRACKER_BROWSER_TEST === "1" ? { distDir: ".next/tracker-test" } : {}),
  async rewrites() {
    const backend = (process.env.BACKEND_URL || "http://localhost:5000").replace(/\/+$/, "");
    return [{ source: "/api/:path*", destination: backend + "/api/:path*" }];
  },
  experimental: {
    agentFeedback: true,
    ...(process.env.TRACKER_BROWSER_TEST === "1" ? { turbopackFileSystemCacheForDev: false } : {}),
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
