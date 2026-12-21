import type { NextConfig } from 'next';

// Supabase hostname is derived from the build-time env so a project restore
// or fork only needs a secret rotation — no code change. Fallback preserves
// the current project when env is not set (e.g. type-check without .env).
const supabaseHost = (() => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) return 'wcoaqlglwxwceqktpckt.supabase.co';
  try {
    return new URL(url).hostname;
  } catch {
    return 'wcoaqlglwxwceqktpckt.supabase.co';
  }
})();

// Content-Security-Policy allowlist: everything the storefront actually talks to.
// 'unsafe-inline' on script-src is required because the static shell bakes inline
// JSON-LD + framework bootstrap scripts, which cannot carry per-request nonces.
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://js.stripe.com https://m.stripe.network.com",
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: https://${supabaseHost} https://catch-22.co.nz https://i0.wp.com https://i1.wp.com https://i2.wp.com`,
  "font-src 'self' data:",
  `connect-src 'self' https://${supabaseHost} https://api.stripe.com https://m.stripe.network.com`,
  'frame-src https://js.stripe.com https://hooks.stripe.com',
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  'upgrade-insecure-requests',
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), browsing-topics=()',
  },
];

// Keep crawlers out of non-content surfaces entirely — fewer index-driven
// crawl requests means fewer function invocations to pay for.
const noIndexPaths = ['/success', '/cancel', '/account', '/admin', '/wishlist'];

const routeHeaders = [
  { source: '/(.*)', headers: securityHeaders },
  ...noIndexPaths.map((source) => ({
    source,
    headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
  })),
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  async headers() {
    return routeHeaders;
  },
  images: {
    // Cache transforms for 31 days — product photos rarely change, so repeat
    // views should never pay a second optimization. Cuts the transformations
    // quota burn dramatically (each unique width×image pair transforms once).
    minimumCacheTTL: 2678400,
    // Slim variant grids: fewer distinct widths = fewer cached transforms.
    deviceSizes: [640, 828, 1080, 1200, 1920],
    imageSizes: [64, 128, 256, 384],
    qualities: [75],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: supabaseHost,
        port: '',
        pathname: '/storage/v1/object/public/**',
      },
      {
        protocol: 'https',
        hostname: 'catch-22.co.nz',
      },
      {
        protocol: 'https',
        hostname: 'i0.wp.com',
      },
      {
        protocol: 'https',
        hostname: 'i1.wp.com',
      },
      {
        protocol: 'https',
        hostname: 'i2.wp.com',
      },
    ],
  },
  turbopack: {},
  experimental: {
    // Next.js otherwise writes "upgrade reminder" instructions into AGENTS.md on
    // every dev/build run (its default is 'security'). Committed agent guidance
    // must not carry instructions injected by a tool that could later tell an
    // agent to change dependencies outside the user's scope — security upgrades
    // are tracked explicitly via Dependabot and AGENTS.md itself.
    agentUpgrade: false,
    // Build-time instant-navigation validation: a route that reads URL data it
    // has not declared (searchParams/params) fails the build instead of surfacing
    // only at runtime. Routes declare what they read via `export const instant =
    // { unstable_samples: [...] }` — see the pages that use searchParams.
    instantInsights: { validationLevel: 'experimental-error' },
    // `instant()` from @next/playwright only holds navigations open when the
    // testing API is compiled in. next dev enables it by default; a production
    // build (which is what the e2e suite serves via `next start`) does not,
    // unless it is opted in here. Without it the instant tests pass on timing
    // instead of structure. Gated to the e2e environment — the Next docs say
    // this must not ship to a live site.
    ...(process.env.E2E_INSTANT_TESTING === '1' ? { exposeTestingApiInProductionBuild: true } : {}),
  },
};

export default nextConfig;
