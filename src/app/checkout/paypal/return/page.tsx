import type { Metadata } from 'next';
import { Suspense } from 'react';
import PayPalReturnClient from './PayPalReturnClient';

export const metadata: Metadata = {
  title: 'Payment Confirmed — Catch-22',
  description: "Your PayPal payment has been captured and your order's being prepared.",
  robots: { index: false, follow: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

/**
 * PayPal appends `token` (the order id), `PayerID`, and our own `promo` /
 * `shipping` / `userId` passthroughs to the return URL.
 *
 * The query string is resolved here, on the server, and handed to the client
 * component as plain props. Reading it client-side with `useSearchParams()`
 * tripped Cache Components' "URL data in a Client Component outside
 * `<Suspense>`" validation, which blocked this route's prerender — a Suspense
 * boundary in the same segment did not satisfy it.
 *
 * `await searchParams` makes the resolution dynamic, so it sits behind a
 * Suspense boundary: the shell (spinner) commits immediately and the capture
 * UI streams in once the query string is known.
 */
export const instant = {
  unstable_samples: [{ searchParams: { token: null, promo: null, shipping: null, userId: null } }],
};

export default function PayPalReturnPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<CaptureSkeleton />}>
      <PayPalCapture searchParams={searchParams} />
    </Suspense>
  );
}

async function PayPalCapture({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  return (
    <PayPalReturnClient
      paypalOrderId={first(params.token)}
      promoCode={first(params.promo)}
      shippingMethodId={first(params.shipping)}
      userId={first(params.userId)}
    />
  );
}

function CaptureSkeleton() {
  return (
    <div className="min-h-[70vh] flex items-center justify-center bg-white pt-(--header-h)">
      <div className="text-center">
        <div className="mx-auto mb-4 h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-secondary" />
        <p className="text-xs font-black uppercase tracking-widest text-slate-600">
          Confirming your payment
        </p>
      </div>
    </div>
  );
}
