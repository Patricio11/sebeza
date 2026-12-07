import "server-only";
import { headers as nextHeaders } from "next/headers";
import { createHash } from "node:crypto";
import { clientIpFromHeaders } from "./ip-headers";

/**
 * Phase 32.2.4: resolve the client IP for rate-limit keys.
 *
 * 2026-12-07 (security audit): the address used to be the LEFT-most
 * entry of `x-forwarded-for`. That entry is whatever the client typed.
 * Vercel overwrites the header, so it was sound there, but behind a
 * plain reverse proxy (the South African VPS move) a caller could send
 * a new made-up address with every request and never meet a limit: the
 * pen test got 60 of 60 password guesses through that way. The header
 * choice now lives in `./ip-headers` and takes the entry the nearest
 * proxy wrote.
 *
 * The value is HASHED before it becomes a key: rate-limit keys end up
 * in logs and in the limiter store, and a raw IP is personal
 * information under POPIA. A truncated SHA-256 keeps the buckets
 * distinct without retaining the address itself.
 */
export async function clientIpKey(): Promise<string> {
  try {
    const h = await nextHeaders();
    // No proxy header (local dev, or a direct connection): fall back to
    // a single shared bucket rather than skipping the limit entirely.
    const raw = clientIpFromHeaders(h) ?? "unknown";
    return createHash("sha256").update(raw).digest("hex").slice(0, 24);
  } catch {
    // `headers()` unavailable (unit-test context): degrade to one
    // shared bucket rather than throwing on a security path.
    return "no-request-context";
  }
}

/**
 * The address itself, for the security event log only (an operator
 * needs the real address to block a source). Never use it as a
 * rate-limit key or for authorisation.
 */
export async function clientIpRaw(): Promise<string | null> {
  try {
    return clientIpFromHeaders(await nextHeaders());
  } catch {
    return null;
  }
}

/**
 * Hash an email for use as a rate-limit key. Same reasoning: keys are
 * not a place to keep identifiers, and the limiter only needs the
 * values to be distinct and stable.
 */
export function emailKey(email: string): string {
  return createHash("sha256")
    .update(email.trim().toLowerCase())
    .digest("hex")
    .slice(0, 24);
}
