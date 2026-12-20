import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  ERROR_COMPONENT_STACK_MAX,
  ERROR_DIGEST_MAX,
  ERROR_MESSAGE_MAX,
  ERROR_PATH_MAX,
  ERROR_STACK_MAX,
  type ErrorReportInput,
} from './error-report';

/**
 * Server-only half of the error-telemetry module: the zod schema (strict bounds
 * for anything reaching the API) and the fingerprint.
 *
 * Kept out of `error-report.ts` because that module is imported by the client
 * error boundaries — importing zod and `node:crypto` from there shipped both to
 * the browser on every route.
 */

export const errorReportSchema = z.object({
  message: z.string().trim().min(1).max(ERROR_MESSAGE_MAX),
  stack: z.string().max(ERROR_STACK_MAX).optional(),
  componentStack: z.string().max(ERROR_COMPONENT_STACK_MAX).optional(),
  digest: z.string().max(ERROR_DIGEST_MAX).optional(),
  path: z.string().max(ERROR_PATH_MAX).optional(),
});

// Compile-time check that the schema and the client-side shape stay in sync.
const _schemaMatchesInput: ErrorReportInput = {} as z.infer<typeof errorReportSchema>;
void _schemaMatchesInput;

/**
 * Groups identical crashes into one triage family: SHA-256 of the message
 * plus the first stack frame (the throw site), hex-truncated to 32 chars.
 * Server-side only: a client-supplied fingerprint would let a
 * bot poison the grouping key with garbage.
 */
export function errorFingerprint(message: string, stack?: string): string {
  // Prefer the first real frame: V8 prefixes stacks with an "Error: msg"
  // header that just duplicates the message, while V8 frames look like
  // "    at fn (file)" and JSC/SpiderMonkey frames like "fn@file".
  const lines = stack?.split('\n').filter((line) => line.trim().length > 0) ?? [];
  const topFrame =
    lines.find((line) => /^\s*at\s/.test(line) || line.includes('@')) ?? lines[0] ?? '';
  return createHash('sha256').update(`${message}\n${topFrame}`).digest('hex').slice(0, 32);
}
