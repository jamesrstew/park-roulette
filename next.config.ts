import type { NextConfig } from "next";

/**
 * Bend Play Passport's domains (lib/brand.ts): front doors to this site,
 * which stays on parkroulette.quest (texts, webhooks, sign-in and the
 * installed app all live there). The bare domain lands on the scoop (the
 * email, events and weather); any other path on the same path here.
 * Temporary (307): nothing is cached, so the site can move later.
 *
 * Arrivals are tagged ?from=bpp (lib/growth/arrival.ts), since a redirect
 * leaves no trace of the host in analytics. Links that already say where
 * they're from keep their own from=. /social is the Instagram and Facebook
 * bio link, so it's tagged ig like parkroulette.quest/ig. /ig itself
 * passes through untouched, so its own route adds from=ig.
 */
const BRAND_HOSTS = [
  "bendplaypassport.com",
  "www.bendplaypassport.com",
  "bendplaygroundpassport.com",
  "www.bendplaygroundpassport.com",
];
const SITE_ORIGIN = "https://parkroulette.quest";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // Card renderers read fonts from public/fonts with readFile, which the
  // bundler can't see: ship them with every function that may draw a card
  // (the writer's endpoints, the sender, the issue pages and images).
  // src/app/font-tracing.test.ts checks the traces after a build.
  outputFileTracingIncludes: {
    "/api/news/**": ["./public/fonts/**"],
    "/api/cron/news-send": ["./public/fonts/**"],
    // The Weekend Pick card (components/news/TextCard.tsx).
    "/api/cron/weekend-pick": ["./public/fonts/**"],
    "/newsletter/**": ["./public/fonts/**"],
    // Instagram slides (lib/social/render.tsx, imported only where slides
    // are drawn).
    "/api/social/**": ["./public/fonts/**"],
    "/api/cron/social": ["./public/fonts/**"],
    "/social/**": ["./public/fonts/**"],
  },
  partialPrefetching: true,
  images: {
    // Only our published Instagram slides go through the optimizer (the
    // /social grid's thumbnails). A day, not forever: a slide taken down
    // (a photo flagged later) leaves the optimizer's cache within a day.
    localPatterns: [
      { pathname: "/social/m/**", search: "" },
      { pathname: "/press/**", search: "" },
    ],
    minimumCacheTTL: 86400,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async redirects() {
    return [
      ...BRAND_HOSTS.flatMap((host) => {
        const has = [
          { type: "host" as const, value: host.replace(/\./g, "\\.") },
        ];
        const untagged = [{ type: "query" as const, key: "from" }];
        return [
          { source: "/ig", has, destination: `${SITE_ORIGIN}/ig` },
          {
            source: "/",
            has,
            missing: untagged,
            destination: `${SITE_ORIGIN}/news?from=bpp`,
          },
          { source: "/", has, destination: `${SITE_ORIGIN}/news` },
          {
            source: "/social",
            has,
            missing: untagged,
            destination: `${SITE_ORIGIN}/social?from=ig`,
          },
          {
            source: "/:path+",
            has,
            missing: untagged,
            destination: `${SITE_ORIGIN}/:path+?from=bpp`,
          },
          { source: "/:path+", has, destination: `${SITE_ORIGIN}/:path+` },
        ].map((r) => ({ ...r, permanent: false }));
      }),
      // Issues moved to /newsletter before issue 1; a 308 keeps old links.
      {
        source: "/news/issues/:path*",
        destination: "/newsletter/:path*",
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          // Origin only, never the path: family invite codes live in
          // /join/<code> addresses and must not ride along with any request
          // (analytics, map tiles, links out).
          { key: "Referrer-Policy", value: "strict-origin" },
          {
            key: "Permissions-Policy",
            value: "geolocation=(self), camera=(), microphone=(), payment=()",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains",
          },
        ],
      },
    ];
  },
  experimental: {
    serverActions: { bodySizeLimit: "1mb" },
  },
};

export default nextConfig;
