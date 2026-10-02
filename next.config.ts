import { createMDX } from "fumadocs-mdx/next";
import type { NextConfig } from "next";

const withMDX = createMDX();

const security = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), interest-cohort=()" },
];

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  serverExternalPackages: ["@electric-sql/pglite"],
  // lets the dev server be shared through a Cloudflare quick tunnel (development only)
  allowedDevOrigins: ["*.trycloudflare.com"],
  outputFileTracingIncludes: {
    "/r/[name]": ["./.registry/r/**"],
    "/source/[...path]": ["./registry/**"],
    "/md/[[...slug]]": ["./content/**"],
    "/*": ["./drizzle/**"],
  },
  async rewrites() {
    return [
      // "View as Markdown": every page has a .md twin
      { source: "/docs.md", destination: "/md/docs" },
      { source: "/docs/:path*.md", destination: "/md/docs/:path*" },
      { source: "/components/:path*.md", destination: "/md/components/:path*" },
    ];
  },
  async headers() {
    return [
      { source: "/:path*", headers: security },
      {
        source: "/cdn/:path*",
        headers: [
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "Cache-Control", value: "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800" },
        ],
      },
    ];
  },
};

export default withMDX(config);
