import { createMDX } from "fumadocs-mdx/next";
import type { NextConfig } from "next";

import { HIDDEN_COLLECTIONS, HIDDEN_ENGINES, HIDDEN_PREFIXES } from "./scripts/lib/catalog.mjs";

const withMDX = createMDX();

const security = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), interest-cohort=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  // no script-src: the theme script and JSON-LD are inline, and a nonce would make every page dynamic
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'; form-action 'self'" },
];

// Hidden collections (scripts/lib/catalog.mjs) are served at their usual URLs only to admins: these paths go
// to the admin-only /staff routes, which answer 404 to everyone else. The public routes do not build them.
const hiddenSlugs = HIDDEN_COLLECTIONS.map((c) => c.slug).join("|");
const hiddenTags = `(?:${HIDDEN_PREFIXES.join("|")})[a-z0-9-]+`;
const hiddenRewrites = [
  { source: `/components/:collection(${hiddenSlugs})`, destination: "/staff/components/:collection" },
  { source: `/components/:collection(${hiddenSlugs})/:slug([a-z0-9-]+)`, destination: "/staff/components/:collection/:slug" },
  { source: `/view/:tag(${hiddenTags})`, destination: "/staff/view/:tag" },
  { source: `/source/registry/components/lumesec/:file(${hiddenTags}\\.[a-z.]+)`, destination: "/staff/source/registry/components/lumesec/:file" },
  { source: `/source/registry/lib/lumesec/:file((?:${HIDDEN_ENGINES.join("|")})\\.ts)`, destination: "/staff/source/registry/lib/lumesec/:file" },
];

const config: NextConfig = {
  // self-contained server in .next/standalone for the Docker image
  output: "standalone",
  reactStrictMode: true,
  poweredByHeader: false,
  serverExternalPackages: ["@electric-sql/pglite"],
  // lets the dev server be shared through a Cloudflare quick tunnel (development only)
  allowedDevOrigins: ["*.trycloudflare.com"],
  outputFileTracingIncludes: {
    "/r/[name]": ["./.registry/r/**", "./.registry/hidden/**"],
    "/source/[...path]": ["./registry/**"],
    "/staff/source/[...path]": ["./registry/**"],
    "/md/[[...slug]]": ["./content/**"],
    "/*": ["./drizzle/**"],
  },
  async rewrites() {
    return {
      beforeFiles: hiddenRewrites,
      afterFiles: [
        // "View as Markdown": every page has a .md twin
        { source: "/docs.md", destination: "/md/docs" },
        { source: "/docs/:path*.md", destination: "/md/docs/:path*" },
        { source: "/components/:path*.md", destination: "/md/components/:path*" },
      ],
      fallback: [],
    };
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
