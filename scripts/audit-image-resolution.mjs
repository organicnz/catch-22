/**
 * Image resolution audit — measures whether `sizes` hints actually let the
 * browser pick a bitmap that covers the crop.
 *
 * Usage:
 *   bun run build
 *   bunx next start -p 3106 &
 *   bun run audit:images            # or BASE_URL=http://localhost:3000 bun run audit:images
 *
 * Why this exists: guessing at `sizes` gets it wrong in both directions. Too low
 * and the browser upscales (blurry product shots); too high and it downloads
 * bytes nobody sees while burning image-transform quota. Measure, then change.
 *
 * For `object-cover`, the bitmap must cover the container on BOTH axes. When the
 * source is wider than the container's aspect ratio, the container HEIGHT is the
 * binding constraint: required bitmap width = renderedH * (naturalW / naturalH).
 * If the browser picked a narrower candidate than that, the crop is upscaled.
 *
 * Reads the real DOM after load: rect, currentSrc, naturalWidth/Height, sizes.
 */

import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL ?? 'http://localhost:3106';
const ROUTES = process.env.AUDIT_ROUTES
  ? process.env.AUDIT_ROUTES.split(',').map((r) => r.trim())
  : ['/cart', '/wishlist', '/gallery', '/products/silicon-soft-baits-x-5'];
const VIEWPORTS = [
  { name: 'mobile', width: 390, height: 844 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'desktop', width: 1440, height: 900 },
];

const CART_KEY = 'catch-22-cart';

// A cart line with no image renders "No Image", so the cart thumbnail would
// never be measured. Pull one real product image from the public API (anon
// key, exactly what the browser uses) and seed it.
async function firstProductImage() {
  try {
    const env = readFileSync('.env.local', 'utf8');
    const pick = (key) => env.match(new RegExp(`^${key}=(.*)$`, 'm'))?.[1]?.trim();
    const url = pick('NEXT_PUBLIC_SUPABASE_URL');
    const key = pick('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
    if (!url || !key) return null;
    const res = await fetch(
      `${url}/rest/v1/products?select=image_url&image_url=not.is.null&limit=1`,
      { headers: { apikey: key, Authorization: `Bearer ${key}` } }
    );
    const rows = await res.json();
    return rows?.[0]?.image_url ?? null;
  } catch {
    return null;
  }
}

const seededImage = await firstProductImage();
const seed = JSON.stringify({
  state: {
    items: [
      {
        id: 16,
        name: 'Braid Test Line',
        price: 25,
        quantity: 2,
        image_url: seededImage,
        slug: 'e2e-16',
      },
    ],
  },
  version: 0,
});

const browser = await chromium.launch();
const rows = [];

for (const vp of VIEWPORTS) {
  for (const route of ROUTES) {
    // deviceScaleFactor pinned to 1: with `srcset` width descriptors the browser
    // divides by density, so naturalWidth is only the raw pixel count at DPR 1.
    const page = await browser.newPage({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 1,
    });
    await page.addInitScript(
      ({ key, value }) => window.localStorage.setItem(key, value),
      { key: CART_KEY, value: seed }
    );
    await page.goto(BASE + route, { waitUntil: 'load' });
    // Lazy images below the fold are not loaded until scrolled near — without
    // this, only above-the-fold images were measured.
    await page.evaluate(async () => {
      await new Promise((resolve) => {
        let y = 0;
        const step = () => {
          y += window.innerHeight;
          window.scrollTo(0, y);
          if (y < document.body.scrollHeight) setTimeout(step, 120);
          else resolve();
        };
        step();
      });
    });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(900);

    const data = await page.evaluate(() =>
      Array.from(document.querySelectorAll('img'))
        .filter((img) => img.currentSrc && img.naturalWidth > 0)
        .map((img) => {
          const rect = img.getBoundingClientRect();
          const style = getComputedStyle(img);
          return {
            src: img.currentSrc.split('/').pop()?.split('?')[0] ?? '',
            sizes: img.getAttribute('sizes') ?? '',
            objectFit: style.objectFit,
            rectW: Math.round(rect.width),
            rectH: Math.round(rect.height),
            natW: img.naturalWidth,
            natH: img.naturalHeight,
          };
        })
    );

    for (const d of data) {
      if (d.rectW === 0 || d.rectH === 0) continue;
      const sourceAspect = d.natW / d.natH;
      const containerAspect = d.rectW / d.rectH;
      // Cover: the bitmap fills both axes, so the tighter axis sets the need.
      // Contain: the image is scaled to fit INSIDE the box, so it can be smaller
      // than rectW when the box is wider than the source aspect.
      const requiredW =
        d.objectFit === 'contain'
          ? Math.min(d.rectW, Math.round(d.rectH * sourceAspect))
          : Math.max(d.rectW, Math.round(d.rectH * sourceAspect));
      const deficit = requiredW - d.natW;
      rows.push({
        viewport: vp.name,
        route,
        file: d.src.slice(0, 28),
        sizes: d.sizes,
        rect: `${d.rectW}x${d.rectH}`,
        candidate: `${d.natW}x${d.natH}`,
        requiredW,
        verdict: deficit > 0 ? `UNDER by ${deficit}px` : 'ok',
        aspect: containerAspect > sourceAspect ? 'container-wider' : 'source-wider',
      });
    }
    await page.close();
  }
}

await browser.close();

const under = rows.filter((r) => r.verdict !== 'ok');
console.log(`images measured: ${rows.length}   under-resolved: ${under.length}\n`);
console.log('--- UNDER-RESOLVED ---');
for (const r of under) {
  console.log(
    `${r.viewport.padEnd(7)} ${r.route.padEnd(38)} ${r.rect.padEnd(10)} src=${r.candidate.padEnd(11)} need=${String(r.requiredW).padEnd(6)} ${r.verdict.padEnd(16)} sizes="${r.sizes}"`
  );
}
console.log('\n--- sample (desktop, first 6) ---');
for (const r of rows.filter((x) => x.viewport === 'desktop').slice(0, 6)) {
  console.log(`${r.route.padEnd(38)} ${r.rect.padEnd(10)} src=${r.candidate.padEnd(11)} ${r.verdict.padEnd(16)} ${r.aspect}`);
}
