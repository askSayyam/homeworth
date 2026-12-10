import type { NextConfig } from "next";

/**
 * Classic rendering model (no cacheComponents) so each page's strategy is
 * explicit and easy to explain: SSG for `/` and `/model`, ISR with
 * `revalidate` for `/leaderboard`, CSR for the signed-in app.
 */
const nextConfig: NextConfig = {
  reactStrictMode: true,
  images: { formats: ["image/avif", "image/webp"] },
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
