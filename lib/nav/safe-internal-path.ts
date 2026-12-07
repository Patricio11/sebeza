/**
 * Phase 29.5  open-redirect guard for `?returnTo=` style round-trips.
 *
 * Only ever returns an INTERNAL app path: it must start with exactly one
 * "/" (rejects protocol-relative "//evil.example"), carry no backslash
 * tricks ("/\evil" parses as protocol-relative in some browsers), no
 * scheme smuggling and no CR/LF header-splitting payloads. Anything
 * suspicious falls back to the caller-supplied safe default.
 */
export function safeInternalPath(
  raw: string | null | undefined,
  fallback: string,
): string {
  if (!raw) return fallback;
  if (!raw.startsWith("/")) return fallback;
  if (raw.startsWith("//")) return fallback;
  if (raw.includes("\\")) return fallback;
  // 2026-12-07 (security audit): ANY control character or space, not
  // just CR/LF. Browsers strip TAB (and CR/LF) from a URL before parsing
  // it, so "/<TAB>/evil.example" arrived here looking internal and left
  // the browser as "//evil.example", i.e. off-site. Confirmed live.
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0020\u007f]/.test(raw)) return fallback;
  if (raw.includes("://")) return fallback;
  return raw;
}
