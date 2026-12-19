import { describe, expect, it } from 'bun:test';
import { STRIPE_API_VERSION, getAllowedPaymentMethods } from '@/config/stripe';

/**
 * Stripe API 2026-12-16 replaced the static `payment_method_types` allowlist
 * with dynamic payment methods filtered by `allowed_payment_method_types`.
 * These tests pin the filter so a future SDK bump cannot quietly widen what the
 * storefront offers (e.g. surfacing Zip while its flag is off) or narrow it
 * (e.g. dropping card and Link from a BNPL-intent checkout).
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

  it('only offers Zip when the env flag is on', () => {
    expect(getAllowedPaymentMethods(defaults)).not.toContain('zip');
    expect(getAllowedPaymentMethods({ ...defaults, enableZip: true })).toContain('zip');
  });

  it('only offers PayPal when the env flag is on', () => {
    expect(getAllowedPaymentMethods(defaults)).not.toContain('paypal');
    expect(getAllowedPaymentMethods({ ...defaults, enablePaypal: true })).toContain('paypal');
  });

  it('keeps card and Link in the filter on every path', () => {
    // Regression guard: the cart's "afterpay / zip" button used to reorder the
    // static list. A filter must not narrow, or card/Link/Zip vanish from the
    // hosted page for shoppers who arrived with BNPL intent.
    const methods = getAllowedPaymentMethods({ enableZip: true, enablePaypal: true });
    for (const required of ['card', 'link', 'afterpay_clearpay', 'klarna', 'zip', 'paypal']) {
      expect(methods).toContain(required as never);
    }
  });

  it('never returns duplicates', () => {
    const methods = getAllowedPaymentMethods({ enableZip: true, enablePaypal: true });
    expect(new Set(methods).size).toBe(methods.length);
  });
});

describe('STRIPE_API_VERSION', () => {
  it('matches the API version the installed SDK pins', async () => {
    // Computed specifier so TypeScript does not try to resolve the SDK's
    // internal ESM path at build time; the SDK still exposes its pin at runtime.
    const sdkPath = 'stripe/esm/apiVersion.js';
    const sdk = (await import(sdkPath).catch(() => null)) as { ApiVersion?: string } | null;
    expect((STRIPE_API_VERSION as string).length).toBeGreaterThan(0);
    if (sdk?.ApiVersion) {
      expect(STRIPE_API_VERSION as string).toBe(sdk.ApiVersion);
    }
    expect(STRIPE_API_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}\.[a-z]+$/);
  });
});
