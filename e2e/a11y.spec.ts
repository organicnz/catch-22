import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';

/**
 * Automated accessibility regression gate (WCAG 2.1 A/AA via axe-core).
 *
 * Runs against the production build served by the shared Playwright web
 * server. Covers the public surfaces customers actually traverse; auth-gated
 * routes (/account, /admin) are excluded — they require seeded credentials
 * and are exercised manually.
 *
 * Serious/critical violations fail CI. Moderate/minor findings are reported
 * but tolerated so the gate stays actionable instead of noisy.
 */

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
);

/**
 * Resolved at run time rather than hardcoded: a renamed or unpublished product
 * would otherwise leave this scanning a 404 page and passing vacuously.
 */
let productPath = '';

test.beforeAll(async () => {
  const { data } = await supabase
    .from('products')
    .select('slug')
    .eq('stock_status', 'instock')
    .limit(1)
    .maybeSingle();
  productPath = data?.slug ? `/products/${data.slug}` : '';
});

const PAGES: { path: string; name?: string }[] = [
  { path: '/' },
  { path: '/products' },
  { path: '/about-us' },
  { path: '/faqs' },
  { path: '/partners' },
  { path: '/contact' },
  { path: '/shipping-returns' },
  { path: '/gallery' },
  { path: '/cart' },
  { path: '/wishlist' },
  { path: '/login' },
  { path: '/search?q=braid' },
  { path: '/privacy-policy' },
  { path: '/terms-and-conditions' },
];

// Sentinel: the real slug is resolved in beforeAll, which runs AFTER the test
// list is collected — so it must be substituted inside the test body.
const PRODUCT_SENTINEL = '/products/__resolved__';
const ROUTES = [...PAGES, { path: PRODUCT_SENTINEL, name: '/products/[slug]' }];

for (const { path, name } of ROUTES) {
  test(`a11y: ${name ?? path} has no serious axe violations`, async ({ page }) => {
    const target = path === PRODUCT_SENTINEL ? productPath : path;
    // No slug = the product-detail route silently drops out of the gate. Fail
    // rather than skip: missing coverage must be loud.
    expect(target, 'no in-stock product resolved — cannot scan /products/[slug]').toBeTruthy();
    // Two determinism guards:
    //  - networkidle hangs on hosted runners (long-lived analytics sockets);
    //    load + a settle beat is enough for an axe scan.
    //  - Animations sampled mid-flight fake color-contrast violations (hero
    //    fades/moves); the app honours prefers-reduced-motion, so scans run
    //    against settled final-state rendering.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const response = await page.goto(target, { waitUntil: 'load' });
    // A 404 renders a valid, violation-free page — that must not read as a pass.
    expect(response?.status(), `${target} must be served for the scan to mean anything`).toBe(200);
    await page.waitForTimeout(500);

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();

    const serious = results.violations.filter((violation) =>
      ['serious', 'critical'].includes(violation.impact ?? '')
    );

    // Always surface the full picture in the report, then gate on serious+.
    const summary = results.violations
      .map((v) => `[${v.impact}] ${v.id}: ${v.help} (${v.nodes.length} nodes)`)
      .join('\n');
    if (summary) {
      const detail = results.violations
        .filter((violation) => ['serious', 'critical'].includes(violation.impact ?? ''))
        .map((v) =>
          v.nodes
            .map((n) => `  ${v.id} → ${n.target.join(' ')} :: ${n.html.slice(0, 140)}`)
            .join('\n')
        )
        .join('\n');
      console.log(`\naxe findings on ${target}:\n${summary}${detail ? `\n${detail}` : ''}`);
    }

    expect(serious, `serious a11y violations on ${target}`).toEqual([]);
  });
}
