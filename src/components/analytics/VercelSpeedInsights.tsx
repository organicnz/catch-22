'use client';

import dynamic from 'next/dynamic';

/**
 * Vercel's `/next` SpeedInsights entry reads `useParams()`/`usePathname()` to
 * attribute beacons to a route. That is URL data, so rendering it on the server
 * blocks the prerendered shell of every route under Cache Components — and a
 * `<Suspense>` boundary in the root layout does not satisfy that validation.
 *
 * Loading it client-only keeps the route attribution while removing it from the
 * prerender path entirely. The beacon is non-critical telemetry, so mounting
 * after hydration costs nothing user-visible.
 */
const SpeedInsights = dynamic(
  () => import('@vercel/speed-insights/next').then((mod) => mod.SpeedInsights),
  { ssr: false }
);

export function VercelSpeedInsights() {
  return <SpeedInsights />;
}
