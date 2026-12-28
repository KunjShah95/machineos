import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // One place decides the address in links and QR codes. On Vercel it is the live address until you set your own.
  env: { NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000") },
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
