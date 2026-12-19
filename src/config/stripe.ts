import type Stripe from 'stripe';

/**
 * The one place the Stripe API version is declared.
 *
 * It must match the version the installed `stripe` SDK pins
 * (`stripe/esm/apiVersion.d.ts`), otherwise the SDK silently re-serialises
 * requests against a contract its own types do not describe. Bumping the SDK
 * is therefore a single-line change here — never three copies drifting apart.
 */
export const STRIPE_API_VERSION = '2026-12-16.endive' as const;

type AllowedPaymentMethod = Stripe.Checkout.SessionCreateParams.AllowedPaymentMethodType;

/** The payment methods this storefront can surface, in Dashboard display order. */
const BASE_METHODS: readonly AllowedPaymentMethod[] = [
  'card',
  'link',
  'afterpay_clearpay',
  'klarna',
];

/**
 * Payment methods offered at Checkout.
 *
 * Stripe API 2026-12-16 removed the static `payment_method_types` allowlist:
 * Checkout now computes the eligible set from Dashboard settings (dynamic
 * payment methods) and `allowed_payment_method_types` merely *filters* it.
 * Two consequences shape this helper:
 *
 * 1. It is a set, not an ordered preference. Display order is owned by the
 *    Dashboard, so the caller's `preferredMethod` can no longer promote BNPL
 *    to the top — requesting Afterpay/Klarna from the cart filters to those
 *    methods so Checkout lands on them.
 * 2. A method that is filtered in but not activated in the Dashboard is simply
 *    not offered, instead of failing the session creation.
 *
 * Feature flags still gate the optional methods (PayPal, Zip), so disabling
 * one in env removes it from the filter immediately.
 */
export function getAllowedPaymentMethods(options: {
  /** Cart intent: 'zip' | 'afterpay' | 'bnpl' | 'klarna' | anything else. */
  preferredMethod?: string;
  enableZip: boolean;
  enablePaypal: boolean;
}): AllowedPaymentMethod[] {
  const { preferredMethod, enableZip, enablePaypal } = options;
  const wantsBnpl =
    preferredMethod === 'zip' ||
    preferredMethod === 'afterpay' ||
    preferredMethod === 'bnpl' ||
    preferredMethod === 'klarna';

  const methods: AllowedPaymentMethod[] = wantsBnpl
    ? ['afterpay_clearpay', 'klarna']
    : [...BASE_METHODS];

  if (wantsBnpl && preferredMethod === 'zip' && enableZip) {
    methods.push('zip');
  }
  if (!wantsBnpl) {
    if (enableZip) methods.push('zip');
    if (enablePaypal) methods.push('paypal');
  }

  return [...new Set(methods)];
}
