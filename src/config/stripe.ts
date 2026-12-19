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
 *
 * The cart's intent (`preferredMethod`) deliberately does **not** narrow this
 * filter. Under the old static list, BNPL intent reordered the list but still
 * offered every method; a filter has no order, so narrowing would silently
 * remove card/Link (and Zip, which the cart's "afterpay / zip" button
 * promises) from the hosted page. Intent therefore maps to Dashboard display
 * order only — see the notes on the cart button. This keeps the offered set
 * identical to the pre-migration behaviour.
 *
 * Feature flags still gate the optional methods (PayPal, Zip), so disabling
 * one in env removes it from the filter immediately.
 */
export function getAllowedPaymentMethods(options: {
  enableZip: boolean;
  enablePaypal: boolean;
}): AllowedPaymentMethod[] {
  const methods: AllowedPaymentMethod[] = [...BASE_METHODS];
  if (options.enableZip) methods.push('zip');
  if (options.enablePaypal) methods.push('paypal');
  return [...new Set(methods)];
}
