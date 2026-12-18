import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.TRACKER_BROWSER_TEST === "1" ? { distDir: ".next/tracker-test" } : {}),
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
