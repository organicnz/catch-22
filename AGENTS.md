# Catch-22: Migration Architectural Guide

## Project Objective

Transform the legacy WordPress/Elementor ecosystem (catch-22.co.nz) into a modern, high-performance headless e-commerce platform. The goal is to achieve feature parity while introducing a "Sensory Luxury" design language and a robust, secure infrastructure.

---

## 🏗 Architectural Blueprint

### 1. Headless E-commerce (Next.js 16)

- **App Router Architecture**: Leveraging Server Components for data fetching and Client Components for interactivity (Cart, Wishlist).
- **Dynamic Routing**: Implementation of `[slug]` patterns for products, categories, and dynamic content pages.
- **Sanitization Layer**: A dedicated utility in `src/app/[slug]/page.tsx` for scrubbing legacy WordPress artifacts and preventing malicious spam injections.

### 2. Backend & Security (Supabase)

- **PostgreSQL Database**: Relational schema for products, categories, content, and coupons.
- **Supabase Auth & MFA**: Secure user management with Multi-Factor Authentication support for account protection.
- **Edge Functions**: Specialized logic for data synchronization, complex server-side operations, and secure Stripe webhook handling.

### 3. "Sensory Luxury" Design System

- **Design Tokens**: Defined directly in `src/app/globals.css` using Tailwind 4 `@theme` (no legacy config file).
- **Core Componentry**: Reusable, high-fidelity components like `ProductCard`, `WishlistButton`, and `Header`.
- **Aesthetic Principles**:
  - **High-Contrast**: Primary Lime (#D1FF00) against Deep Secondary (#0F172A).
  - **Fluidity**: 500ms-700ms ease-out transitions for interactive elements.
  - **Clarity**: Heavy use of tracking (letter-spacing) and black-weight typography for a premium feel.

---

## 🛠 Working Stack (Simplified)

- **Runtime & Package Manager**: Bun (All package management, scripts, runtime, and test execution — zero node/npm/yarn/pnpm dependencies)
- **Type Checking**: `tsrs` (Rust-based TypeScript type checking, `tsrs --noEmit` — zero legacy `tsc`).
  `typescript` 5.9.x is a **declared** devDependency on purpose: Next loads the JS compiler API for
  its own build-time check, and relying on a hoisted transitive (it once came in via the `vercel`
  CLI) broke clean-install builds
- **Linting & Formatting**: Pure Native `bun lint` & `bun fmt` (C++/Zig sub-15ms execution in `bunfig.toml` — zero Biome/ESLint/Prettier)
- **Git Automation**: Lefthook (Fast Rust/Go git hooks runner)
- **Frontend**: Next.js 16 (App Router + React 19) with `cacheComponents` + `partialPrefetching`. Every
  route commits a static shell; dynamic data streams behind `<Suspense>`
- **Testing**: `bun test` (unit) + Playwright (e2e). Both run in CI — see Verification & Gates below
- **Backend**: Supabase (Database, Auth, Storage via REST client)
- **Payments**: Stripe (Express Checkout & Webhooks) + Direct Bank Transfer (NZ ANZ direct deposit)
- **Styling**: Tailwind CSS 4 (Native CSS variables)
- **State**: Zustand (Persistent cart & wishlist)
- **Agent Skills**: Vercel agent skills installed via `skills` CLI (see `.agents/skills/`, pinned in `skills-lock.json`)

---

## ✅ Verification & Gates

What actually fails a pull request:

| Gate             | Workflow            | Enforces                                                                                                              |
| ---------------- | ------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Lint & types     | `deploy.yml`        | `bun fmt --check`, `bun lint`, `tsrs --noEmit`                                                                        |
| Unit             | `deploy.yml`        | `bun test`                                                                                                            |
| E2E              | `e2e.yml`           | 41 Playwright tests: a11y on 15 public routes, instant navigation, link integrity, header clearance, bank-transfer UI |
| Supabase         | `deploy.yml` (main) | migrations, edge-function deploy, post-deploy boot probes                                                             |
| Production build | Vercel              | preview deploy per PR, production on merge                                                                            |

`e2e.yml` runs **read-only** specs only. `contact.spec.ts` is deliberately excluded: submitting the
contact form inserts real rows into the production `contact_submissions` table and there is no
staging database. `bank-transfer.spec.ts` is safe — it asserts validation without placing an order.
Do not add `contact.spec.ts` to CI without a staging database.

Local equivalents: `bun run check:ci`, `bun test`, `bun run build`.

For Playwright locally, name the read-only specs — a bare `bunx playwright test` also selects
`contact.spec.ts`, which writes to the **production** `contact_submissions` table:

```sh
# build with the instant-navigation testing API compiled in (e2e only — never in prod)
E2E_INSTANT_TESTING=1 bun run build
bunx playwright test e2e/a11y.spec.ts e2e/instant.spec.ts e2e/link-integrity.spec.ts \
  e2e/header-clearance.spec.ts e2e/bank-transfer.spec.ts
```

`E2E_INSTANT_TESTING=1` is what lets `instant()` hold navigations open: without it a production
build serves dynamic data whenever it is ready, so the instant tests pass on timing rather than on
route structure. A normal `bun run build` omits the flag; CI sets it only in `e2e.yml`.

---

## 🧭 Deliberate Decisions (do not "fix" without reading)

- **`use cache: remote` is not enabled.** Durable cross-deploy cache entries need a configured
  cache handler, which is an infrastructure/cost decision against the free-tier posture below —
  not a code tweak.
- **Image `sizes` describe layout width only, and are not inflated "for sharpness".** Every
  distinct width × image pair is a billable transformation. Where an `object-cover` crop of a wide
  source genuinely under-resolves, measure the chosen candidate before changing a hint.
- **`/products` is an instant route because metadata streams.** `generateMetadata` awaits
  `searchParams` for per-category titles; Next streams metadata for users and returns blocking HTML
  to the crawlers in `htmlLimitedBots`. Adding `export const instant = false` back would regress
  it — `e2e/instant.spec.ts` fails if the catalogue shell stops committing.
- **`typescript` stays on 5.9.x while `tsrs` 7.x does the checking** (see Deferred Upgrades).
- **`/account` and `/admin*` are not scanned by the a11y gate** — they need seeded credentials.
  That is a fixture decision, not an oversight.

---

## 🧠 Agent Skills (Vercel)

Installed from `vercel-labs/agent-skills` via `bunx skills add`. Load on demand; do not re-install.

| Skill                           | Use when                                                           |
| ------------------------------- | ------------------------------------------------------------------ |
| `vercel-react-best-practices`   | Writing/refactoring React or Next.js code (performance patterns).  |
| `vercel-composition-patterns`   | Component architecture, compound components, provider APIs.        |
| `web-design-guidelines`         | UI/accessibility audits ("review my UI").                          |
| `vercel-react-view-transitions` | Page/route animations via the View Transition API.                 |
| `deploy-to-vercel`              | Deploying the app or creating preview deployments.                 |
| `vercel-cli-with-tokens`        | Vercel CLI automation with access tokens (CI).                     |
| `vercel-optimize`               | Cost/performance optimization of the deployed project.             |
| `react-native-skills`           | Not applicable to this web-only project (installed for reference). |
| `writing-guidelines`            | Docs/prose style review.                                           |

Update with `bunx skills update`; restore with `bunx skills experimental_install`.

---

## ⏸ Deferred Upgrades

- **TypeScript 7**: runtime is `tsrs@7.1.0` (TS 7 native typechecker) and tsconfig is TS7-shaped
  (`moduleResolution: bundler`). Next.js still loads the _JS_ compiler API for its own build-time
  check (`lib/typescript.js`, removed in TS 7.0), so the `typescript` package stays on 5.9 until
  Next.js ships native-TS builds (vercel/next.js#95633). Revisit when that lands.
- **TypeScript 6**: bridge release only (deprecations); no value while blocked on 7.
- Revisit after the Next.js 16.3.x line announces native-TS builds.

### Vercel Free-Tier Conservation Mode

The team shares one Fluid Active CPU pool (4 hrs / rolling 30 days) across all projects. Deliberate posture — do not revert without checking the Usage dashboard:

- All catalog/content `cacheLife` profiles are **`hours`** (not `minutes`) to minimize background renders; price/stock edits propagate within the hour.
- Middleware runs **only** on `/account`, `/admin`, `/login`.
- Image transforms: 31-day cache, slim variant grids, logo served unoptimized, qualities locked to 75.
- Sitemap is fully static (`○`). Fuzzed content OG slugs fail fast with 404.
- Rate limits: checkout 10/min/IP, contact 3/10min/IP.
  When the store generates revenue, move to Pro and revisit TTLs (`minutes`) for price freshness.

---

## 🗺 Migration Roadmap

### Phase 1: Core Infrastructure (Completed)

- [x] Supabase project initialization and schema design.
- [x] Next.js 16 project structure and base styling.
- [x] Primary Header and Footer navigation mirroring.

### Phase 2: Feature Parity & UI Hardening (Completed)

- [x] **Home Page**: Hero section and "Best Sellers" grid with hardened design tokens.
- [x] **Products**: Dynamic category filtering and individual product detail views.
- [x] **Cart & Checkout**: Persistent cart state and Stripe session integration.
- [x] **Logbook (Blog)**: Content migration with aggressive spam filtering.

### Phase 3: Content Population & Asset Migration (Completed)

- [x] **Static Pages**: FAQs, About Us, Partners, and Gallery (Catch-Snaps).
- [x] **Asset Hardening**: Mapping partner logos, community gallery images, and "Sledger Rigs" content.
- [x] **Legal**: Terms of Service, Privacy Policy, and Shipping/Returns.

### Phase 4: Production Hardening (Completed)

- [x] **Documentation**: Finalizing README, AGENTS, and CLAUDE guides.
- [x] **Sensory Design**: Full hardening of ProductCard and Gallery components.
- [x] **Final QA**: End-to-end checkout flow validation and cross-device testing.
- [x] **Stripe Production**: Transitioning from test keys to live environment.

### Phase 5: Stack Hardening Round (Current)

- [x] **Error Telemetry**: Supabase-native error beacon — `error_reports` table (anon insert-only RLS), rate-limited `/api/report-error`, wired into `error.tsx` / `global-error.tsx`.
- [x] **Full-Text Search**: Weighted `tsvector` generated columns + GIN indexes + ranked RPCs (`search_products`, `search_content`); `/search` uses ranked FTS with ILIKE fallback for un-migrated previews.
- [x] **A11y Regression Gate**: `@axe-core/playwright` suite (`e2e/a11y.spec.ts`) over **15** public routes — including `/products/[slug]`, `/cart`, `/wishlist`, `/login`, `/search` and the legal pages; serious/critical violations fail CI. Each route asserts a 200 before scanning (a 404 also has no violations) and the product slug is resolved live rather than hardcoded. `/account` and `/admin*` are excluded — they need seeded credentials.
- [x] **Contrast Remediation**: `--primary-ink` (#5c7500) token for lime-on-light text; lime-bg CTAs use dark text; slate-300/400 grays lifted on light surfaces. Raw lime reserved for dark surfaces/non-text accents.
- [x] **Bundle Hygiene**: Removed dead `mime-types`; React Query devtools dev-only gated; patch bumps.
- [x] **Cart Route Crash Fix**: `/cart` rendered the error boundary in production — `env.ts` validated `{ ...process.env }`, which bundlers cannot statically inline on the client (empty stub → ZodError at module scope via `StripeExpressCheckout`). Public vars are now picked as dotted accesses (inlined); spreads remain server-only.
- [x] **Contact Email Delivery**: `contact_submissions` had no consumer (messages invisible). New `20260825140000_contact_notification.sql` + `20260825150000_contact_sender_copy.sql` + `notify-contact` Edge Function: the server action inserts (returning id), invokes the function directly and awaits `{emailed, copied}` — the UI reports real per-email success/failure instead of blanket success. Atomic `email_sent_at` claim = exactly one notification per row ever (replay/double-submit-proof under `--no-verify-jwt`); global 20/10-min volume cap inside the function resists anon-key floods. Opt-in sender copy (`wants_copy`) locked to the row's own address. Tested at every layer: vitest action matrix (13 cases), Playwright e2e over a controllable mock function (`CONTACT_FUNCTION_URL`, `scripts/mock-notify-contact.mjs`) driving all status branches, axe a11y on `/contact`. No secrets in SQL, no Vault step.
- Migration note: `20260825120000_error_reports.sql` + `20260825130000_fts_search.sql` apply via CI db push on merge to main.
- [x] **Daily Compatibility Workflow**: `.github/workflows/daily-compat.yml` runs nightly (21:17 UTC) — frozen install, lint/format/types, unit, production build, live `/api/health` + edge-function boot probes for all three functions. (E2E moved out of this job: it now runs per-PR in `e2e.yml`.) Advisory AI review job (`scripts/ai-review.mjs`, Groq gpt-oss-120b + Z.ai glm-4.6, keys in GH secrets only) reviews the last 24h of diffs with progressive payload truncation for free-tier token caps; model output never gates CI.
- [x] **RLS Role-Repair Pattern**: project restore/re-provisioning can orphan policy→role OID references (`pg_policies` masks empty polroles as `{public}`) — policies then match nobody and default-deny silently. `20260825160000_contact_rls_role_repair.sql` fixes the incident on `contact_submissions`; recreate-and-rebind is the playbook for any table showing "policy exists but denies everyone".
- [x] **Direct Bank Transfer & Afterpay (BNPL)**: Enabled direct bank deposit checkout (`ANZ · No card needed`) backed by encrypted environment secrets. Implemented `/checkout/bank-transfer` route with order cost breakdown and single-click copy, order management in Supabase (`orders` + `order_items` with status `on-hold`), automated order reference generation (`CATCH22-<id>`), and dual email notifications to client and customer via Resend. Integrated Afterpay (`afterpay_clearpay`) with 4-instalment badges across product cards, product pages, and cart. Validated catalog inventory (27 spools of braid across 300m, 500m, and 1000m) and verified end-to-end checkout flow.
- [x] **Pure Bun & Rust-Based Toolchain Hardening**: Fully excised legacy `node` runtime and packages:
  - Package manager & runtime: Pure `bun` (`engines: { bun: ">=1.4.0" }`, `@types/bun`, zero `@types/node`).
  - Type checking: Swapped legacy `tsc` for `tsrs` (`tsrs --noEmit`). `typescript` is still a declared devDependency at 5.9.x because Next's own build-time check loads the JS compiler API — it must never again resolve as a hoisted transitive (that broke clean-install builds when the `vercel` CLI moved it behind an optional dependency).
  - Linting & Formatting: Native `bun lint` + `bun fmt` in `bunfig.toml` (<15ms execution), removing all legacy ESLint, Prettier, and Biome dependencies.
  - Test suites: Native runner support (`bun test`), excised all legacy `// @vitest-environment node` docblocks, all 212 unit tests passing clean.
  - Vercel production deployment verified live on `https://www.catch-22.co.nz`.
- [x] **Vercel Native Compute Streamlining**: Excised redundant `next build` / production build and local e2e build jobs from GitHub Actions workflows (`.github/workflows/deploy.yml` and `.github/workflows/daily-compat.yml`). Next.js application builds, serverless compilation, and preview/production deployments are executed natively on Vercel compute, eliminating duplicate compute while preserving fast lint, typecheck (`tsrs`), unit tests (`bun test`), and Supabase migrations/edge functions in CI.
- [x] **Next 16.5.3 + Stripe 23**: framework upgrade (16.4 received no further security backports; 7 open Dependabot runtime advisories all fixed at 16.4.5 and closed by this bump). Stripe API 2026-12-16 removed the static `payment_method_types` allowlist — checkout now sends `allowed_payment_method_types` (a filter over dynamic payment methods), and the API version lives once in `src/config/stripe.ts` instead of drifting across three files. `experimental.agentUpgrade` is off so the CLI cannot inject upgrade instructions into this file.
- [x] **Instant Shells on Every Route**: six Cache Components "URL data in a Client Component outside `<Suspense>`" errors eliminated (root cause: `@vercel/speed-insights/next` calls `useParams()` and is rendered from the root layout — now loaded client-only via `next/dynamic`). The PayPal return page resolves its query string on the server instead of with `useSearchParams`. Build diagnostics 6 → 0.
- [x] **Instant `/products`**: dropped `export const instant = false`; the catalogue streams behind `Suspense` and `generateMetadata` streams for users (blocking HTML only for `htmlLimitedBots` crawlers). Route type `ƒ` → `◐`, per-category titles verified live, guarded by `e2e/instant.spec.ts`.
- [x] **Image `sizes` Discipline**: every `next/image` `fill` declares `sizes` matched to its real container/breakpoint; hints describe layout width and are not inflated, because each width×image pair is a billable transformation under the free-tier posture.

---

## 🛡 Security & Sanitization

The `sanitizeWPContent` helper is critical for brand integrity. It handles:

1. **Shortcode Extraction**: Replaces legacy WPForms with native Next.js contact components.
2. **Spam Blacklist**: Aggressive filtering of keywords (Casino, Slot, Betting) and their surrounding elements.
3. **Link Hardening**: Strips unauthorized outbound links while preserving trusted domains (Supabase, Stripe).

---

## 📋 Guidelines for Future Development

1. **Maintain Aesthetic Consistency**: All new components must use defined design tokens.
2. **SEO First**: Every dynamic page MUST implement `generateMetadata` for unique titles and descriptions.
3. **Sanitize Everything**: Any data coming from the `content` table in Supabase MUST pass through the sanitization helper.
4. **Performance Budgets**: Monitor LCP and keep client-side bundles minimal.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
