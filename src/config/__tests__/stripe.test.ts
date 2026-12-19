import { describe, expect, it } from 'bun:test';
import Stripe from 'stripe';
import { STRIPE_API_VERSION, getAllowedPaymentMethods } from '@/config/stripe';

/**
 * Stripe API 2026-12-16 replaced the static `payment_method_types` allowlist
 * with dynamic payment methods filtered by `allowed_payment_method_types`.
 * These tests pin the filter semantics so a future SDK bump cannot quietly
 * widen what the storefront offers (e.g. surfacing Zip while its flag is off).
 */
describe('getAllowedPaymentMethods()', () => {
  const defaults = { enableZip: false, enablePaypal: false };

  it('offers card, Link and both BNPL methods by default', () => {
    expect(getAllowedPaymentMethods(defaults)).toEqual([
      'card',
      'link',
      'afterpay_clearpay',
      'klarna',
    ]);
  });

  it('narrows to BNPL methods when the cart asked for BNPL', () => {
    for (const preferredMethod of ['afterpay', 'bnpl', 'klarna', 'zip']) {
      const methods = getAllowedPaymentMethods({ ...defaults, preferredMethod });
      expect(methods).toEqual(['afterpay_clearpay', 'klarna']);
    }
  });

  it('ignores unknown cart intent instead of throwing', () => {
    expect(getAllowedPaymentMethods({ ...defaults, preferredMethod: 'card' })).toContain('card');
    expect(getAllowedPaymentMethods({ ...defaults, preferredMethod: undefined })).toContain('card');
  });

  it('only offers Zip when the env flag is on', () => {
    expect(getAllowedPaymentMethods(defaults)).not.toContain('zip');
    expect(getAllowedPaymentMethods({ ...defaults, enableZip: true })).toContain('zip');

    // BNPL intent must honour the same flag — the old code pushed 'zip'
    // unconditionally on the zip-preferred branch.
    expect(getAllowedPaymentMethods({ preferredMethod: 'zip', ...defaults })).not.toContain('zip');
    expect(
      getAllowedPaymentMethods({ preferredMethod: 'zip', enableZip: true, enablePaypal: false })
    ).toContain('zip');
  });

  it('only offers PayPal when the env flag is on', () => {
    expect(getAllowedPaymentMethods(defaults)).not.toContain('paypal');
    expect(getAllowedPaymentMethods({ ...defaults, enablePaypal: true })).toContain('paypal');
  });

  it('never returns duplicates', () => {
    const methods = getAllowedPaymentMethods({
      preferredMethod: 'bnpl',
      enableZip: true,
      enablePaypal: true,
    });
    expect(new Set(methods).size).toBe(methods.length);
  });
});

describe('STRIPE_API_VERSION', () => {
  it('matches the API version the installed SDK pins', () => {
    expect<string>(STRIPE_API_VERSION).toBe(Stripe.API_VERSION);
    expect(STRIPE_API_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}\.[a-z]+$/);
  });
});
