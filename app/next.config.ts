import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Lets two dev servers or builds run side by side (NEXT_DIST_DIR=.next-landing).
  distDir: process.env.NEXT_DIST_DIR || ".next",
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
    resolveAlias: {
      // @anchor-lang/core's browser build still has a require("fs") on a Node-only path.
      fs: { browser: "./src/lib/shims/empty.ts" },
    },
  },
};

export default nextConfig;
