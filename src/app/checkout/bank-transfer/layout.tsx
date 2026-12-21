import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Bank Transfer & Pick-up Checkout — Catch-22',
  description:
    'Pay by direct bank deposit (ANZ, 0% surcharge) or collect from our Auckland North Shore location with cash. No credit card needed.',
  robots: { index: false, follow: false },
};

/**
 * The page is a client component and reads promo / shipping / postcode via
 * useSearchParams; the segment config has to live in a server module, so the
 * instant samples are declared here. Without them the build-time instant
 * validation (instantInsights) fails on the undeclared search-param access.
 */
export const instant = {
  unstable_samples: [{ searchParams: { promo: null, shipping: null, postcode: null } }],
};

export default function BankTransferLayout({ children }: { children: React.ReactNode }) {
  return children;
}
