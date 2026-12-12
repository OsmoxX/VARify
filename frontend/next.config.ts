import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // samodzielny serwer (.next/standalone) — obraz produkcyjny bez pełnego node_modules
  output: "standalone",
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
