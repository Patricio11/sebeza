/**
 * Phase 9  Rate limiter resolver + convenience wrapper.
 *
 * STATUS (2026-05-23): dormant by default  no call sites wired.
 *
 * Why dormant: the project decision is to NOT pre-emptively rate-limit
 * before we see real abuse. Pre-emptive rate limits trade real
 * legitimate-user friction (and operational complexity) for theoretical
 * defence. The existing controls  verified-org gates, per-action
 * consent checks, the 30-day reveal-gate window, audit logging,
 * scrypt-hashed passwords, 2FA on privileged roles  carry the load.
 *
 * The module exists ready-to-wire. To re-enable for a specific
 * action, import `enforce` from this module and gate the action:
 *
 *   const r = await enforce("reveal", `${orgId}:${profileId}`);
 *   if (!r.ok) return fail("Too many reveals  slow down.");
 *
 * `getRateLimiter()` returns the configured implementation: the
 * shared database store in production, memory in dev and tests (see
 * `rateLimitStoreName` below).
 */

import "server-only";
import { memoryRateLimiter } from "./memory";
import { postgresRateLimiter } from "./postgres";
import type { BucketName, RateLimitResult, RateLimiter } from "./types";

let cached: RateLimiter | null = null;

/**
 * 2026-12-07 (security audit, C10): which store holds the counts.
 *
 *   SEBENZA_RATE_LIMIT_STORE=db      shared table (rate_limit_hits)
 *   SEBENZA_RATE_LIMIT_STORE=memory  per-process counts
 *
 * Unset: the database in production, memory everywhere else (local dev
 * and the vitest suites, which reset the in-memory store between
 * tests). The database store is what makes the limits hold when more
 * than one app process serves the site.
 */
export function rateLimitStoreName(): "db" | "memory" {
  const v = process.env.SEBENZA_RATE_LIMIT_STORE?.toLowerCase();
  if (v === "db" || v === "memory") return v;
  return process.env.NODE_ENV === "production" ? "db" : "memory";
}

function getRateLimiter(): RateLimiter {
  if (cached) return cached;
  cached = rateLimitStoreName() === "db" ? postgresRateLimiter : memoryRateLimiter;
  return cached;
}

export async function enforce(
  bucket: BucketName,
  key: string,
): Promise<RateLimitResult> {
  const limiter = getRateLimiter();
  return limiter.check(bucket, key);
}

/**
 * Phase 32.2.4b  read the budget without spending it. For buckets
 * where only FAILURES should count (sign-in, 2FA): `peek` at the top
 * of the action, `enforce` on the failure path. See RateLimiter.peek.
 */
export async function peek(
  bucket: BucketName,
  key: string,
): Promise<RateLimitResult> {
  const limiter = getRateLimiter();
  return limiter.peek(bucket, key);
}

export type { RateLimitResult, BucketName } from "./types";
