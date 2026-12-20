/**
 * Public (browser-visible) environment values — deliberately zod-free.
 *
 * `@/lib/env` validates the whole environment with zod, which is server-only
 * weight. The two client components that need a publishable key and the PayPal
 * flag used to import it, which pulled zod into the client bundle for /cart and
 * the express-checkout button. They import from here instead.
 *
 * Values are read as dotted NEXT_PUBLIC_* member accesses on process.env so Next
 * can inline them at build time (a spread is opaque to the bundler and yields
 * undefined in the browser — that once bricked /cart).
 */
export const publicEnv = {
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '',
  NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? '',
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL ?? 'https://catch-22.co.nz',
  NEXT_PUBLIC_PAYPAL_ENABLED: process.env.NEXT_PUBLIC_PAYPAL_ENABLED,
} as const;
