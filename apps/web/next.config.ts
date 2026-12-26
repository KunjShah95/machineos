import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: { position: "bottom-right" }, // the left corner is where the sidebar shows your name
  cacheComponents: true,
  serverExternalPackages: ["pdfkit"],
  outputFileTracingIncludes: { "/api/*": ["./src/server/fonts/*"] },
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
