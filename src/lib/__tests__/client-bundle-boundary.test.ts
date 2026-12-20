import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * Bundle-boundary guard.
 *
 * `error-report.ts` is imported by the client error boundaries, which render on
 * every route. It once also held the zod schema and the `node:crypto`
 * fingerprint, which shipped a crypto polyfill plus zod to the browser: a
 * ~400 KB chunk in the root layout graph (measured, then removed).
 *
 * `env-public.ts` exists for the same reason: `@/lib/env` imports zod, and two
 * client components imported it just for a publishable key.
 *
 * These are source-level assertions because the failure mode is a *bundling*
 * one: nothing at runtime breaks, the page just gets 500 KB heavier. A test
 * that reads the import lines catches it before a bundle-size regression ships.
 */

const root = path.resolve(import.meta.dir, '../../..');

function source(rel: string): string {
  return readFileSync(path.join(root, rel), 'utf8');
}

describe('client-safe modules stay free of server-only weight', () => {
  it('error-report.ts imports neither node:crypto nor zod', () => {
    const src = source('src/lib/error-report.ts');
    expect(src).not.toMatch(/from ['"]node:/);
    expect(src).not.toMatch(/from ['"]zod['"]/);
    expect(src).not.toMatch(/require\(['"](node:)?(crypto|zod)/);
  });

  it('env-public.ts imports neither node:* nor zod', () => {
    const src = source('src/lib/env-public.ts');
    expect(src).not.toMatch(/from ['"]node:/);
    expect(src).not.toMatch(/from ['"]zod['"]/);
  });

  it('the error boundaries import the client-safe module only', () => {
    for (const file of ['src/app/error.tsx', 'src/app/global-error.tsx']) {
      const src = source(file);
      expect(src).toMatch(/from ['"]@\/lib\/error-report['"]/);
      expect(src).not.toMatch(/error-report\.server/);
    }
  });

  it('the server half keeps the crypto fingerprint and the zod schema', () => {
    const src = source('src/lib/error-report.server.ts');
    expect(src).toMatch(/from ['"]node:crypto['"]/);
    expect(src).toMatch(/from ['"]zod['"]/);
    expect(src).toMatch(/export function errorFingerprint/);
    expect(src).toMatch(/export const errorReportSchema/);
  });
});
