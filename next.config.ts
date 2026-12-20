import type { NextConfig } from "next";

/** The site's own address (lib/site.ts SITE_URL, read here at build). */
const SITE_ORIGIN = (
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://parkroulette.quest"
).replace(/\/$/, "");
const SITE_HOST = new URL(SITE_ORIGIN).host;
/** Every host of ours that should land on the site's own host. */
const OTHER_HOSTS = [
  "parkroulette.quest",
  "www.parkroulette.quest",
  "bendplaypassport.com",
  "www.bendplaypassport.com",
  "bendplaygroundpassport.com",
  "www.bendplaygroundpassport.com",
];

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
      // Bend Play Passport (lib/brand.ts): every other host we own sends
      // its pages to the site's own host, path and query kept. Inert until
      // NEXT_PUBLIC_SITE_URL names the new domain (it skips the site's own
      // host). Never /api: webhooks (Twilio, Resend, Meta) and the
      // routines post to parkroulette.quest and must not be redirected.
      ...OTHER_HOSTS.filter((h) => h !== SITE_HOST).map((host) => ({
        source: "/:path((?!api/).*)",
        has: [{ type: "host" as const, value: host }],
        destination: `${SITE_ORIGIN}/:path`,
        permanent: true,
      })),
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
