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
    // Ambient configuration first (CI exports these), then .env.local for a
    // developer checkout — same order the Playwright config uses.
    const local = (() => {
      try {
        return readFileSync('.env.local', 'utf8');
      } catch {
        return '';
      }
    })();
    const pick = (key) =>
      process.env[key]?.trim() || local.match(new RegExp(`^${key}=(.*)$`, 'm'))?.[1]?.trim();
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
if (!seededImage) {
  // Without an image the cart/wishlist rows render "No Image" and drop out of
  // the audit silently — say so instead of reporting a clean run.
  console.warn(
    'WARN: no product image could be fetched (missing NEXT_PUBLIC_SUPABASE_*?) — cart and wishlist thumbnails will not be measured.'
  );
}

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

// The wishlist page reads its own zustand store; without seeding it, /wishlist
// renders an empty state and has no images to measure.
const WISHLIST_KEY = 'wishlist-storage';
const wishlistSeed = JSON.stringify({
  state: {
    items: seededImage
      ? [
          {
            id: 16,
            name: 'Braid Test Line',
            slug: 'e2e-16',
            price: 25,
            image_url: seededImage,
          },
        ]
      : [],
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
      ({ cartKey, cartValue, wishKey, wishValue }) => {
        window.localStorage.setItem(cartKey, cartValue);
        window.localStorage.setItem(wishKey, wishValue);
      },
      { cartKey: CART_KEY, cartValue: seed, wishKey: WISHLIST_KEY, wishValue: wishlistSeed }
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
          // `naturalWidth` is density-corrected for srcset images: a 640w
          // candidate served into a 320px slot reports naturalWidth 320. The
          // real bitmap width for next/image is the `w` query parameter; for
          // anything else fall back to naturalWidth x DPR (we pin DPR 1).
          let bitmapW = Math.round(img.naturalWidth * (window.devicePixelRatio || 1));
          try {
            const w = Number(new URL(img.currentSrc, location.href).searchParams.get('w'));
            if (Number.isFinite(w) && w > 0) bitmapW = w;
          } catch {
            /* keep the fallback */
          }
          return {
            src: img.currentSrc.split('/').pop()?.split('?')[0] ?? '',
            sizes: img.getAttribute('sizes') ?? '',
            objectFit: style.objectFit,
            rectW: Math.round(rect.width),
            rectH: Math.round(rect.height),
            natW: img.naturalWidth,
            natH: img.naturalHeight,
            bitmapW,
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
      const deficit = requiredW - d.bitmapW;
      rows.push({
        viewport: vp.name,
        route,
        file: d.src.slice(0, 28),
        sizes: d.sizes,
        rect: `${d.rectW}x${d.rectH}`,
        candidate: `${d.bitmapW}w`,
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
