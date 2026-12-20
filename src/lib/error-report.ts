/**
 * Client error telemetry — the browser-safe half.
 *
 * `errorFingerprint` (SHA-256 grouping key) and the zod validation schema live
 * in `error-report.server.ts`. They used to share this module, which meant the
 * error boundaries (`app/error.tsx`, `app/global-error.tsx`) — client
 * components, rendered on every route — pulled `node:crypto` and `zod` into the
 * browser bundle: ~400 KB of polyfill in the root layout graph.
 *
 * This module must stay free of `node:*` imports and of zod. The bounds here
 * mirror the server schema so junk is rejected before it leaves the browser,
 * but they are plain checks, not a parser.
 */

export const ERROR_MESSAGE_MAX = 500;
export const ERROR_STACK_MAX = 2000;
export const ERROR_COMPONENT_STACK_MAX = 1000;
export const ERROR_DIGEST_MAX = 64;
export const ERROR_PATH_MAX = 300;

export type ErrorReportInput = {
  message: string;
  stack?: string;
  componentStack?: string;
  digest?: string;
  path?: string;
};

/** Optional fields are valid when absent; when present they must fit the bound. */
function withinBounds(value: unknown, max: number): boolean {
  return value === undefined || (typeof value === 'string' && value.length <= max);
}

function isValidReport(report: ErrorReportInput): boolean {
  return (
    typeof report.message === 'string' &&
    report.message.length > 0 &&
    report.message.length <= ERROR_MESSAGE_MAX &&
    withinBounds(report.stack, ERROR_STACK_MAX) &&
    withinBounds(report.componentStack, ERROR_COMPONENT_STACK_MAX) &&
    withinBounds(report.digest, ERROR_DIGEST_MAX) &&
    withinBounds(report.path, ERROR_PATH_MAX)
  );
}

/**
 * Fire-and-forget beacon used by the error boundaries. Never throws and never
 * blocks recovery UI: keepalive fetch survives unload-triggered resets, and
 * every failure mode is swallowed. Safe to call from anywhere client-side.
 */
export function reportClientError(error: unknown, extras: Partial<ErrorReportInput> = {}): void {
  try {
    const message =
      error instanceof Error ? error.message : typeof error === 'string' ? error : 'Unknown error';

    const merged = {
      stack: error instanceof Error ? error.stack : undefined,
      path: typeof window !== 'undefined' ? window.location.pathname : undefined,
      ...extras,
    };

    // The server schema trims the message; apply the same trim *after* extras
    // so an override is normalised the same way (previously the spread replaced
    // the trimmed value and the bounds check measured it untrimmed).
    const payload: ErrorReportInput = {
      ...merged,
      message: (merged.message ?? message).trim(),
    };

    if (!isValidReport(payload)) return;

    void fetch('/api/report-error', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Telemetry must never become its own incident.
  }
}
