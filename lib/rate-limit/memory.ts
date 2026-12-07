/**
 * Phase 9  In-memory sliding-window rate limiter.
 *
 * Fine for dev + single-instance production. When the deployment goes
 * multi-instance, the Upstash adapter takes over (set
 * UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN in env). The
 * interface in `./types` is the seam.
 *
 * Sliding window approximation: we keep a circular buffer of the last
 * N hit timestamps per key; on each check we count entries inside the
 * window. Simpler + cheaper than true sliding logs at the budgets we
 * use.
 */

import "server-only";
import { BUCKETS, type BucketName, type RateLimitResult, type RateLimiter } from "./types";

interface Entry {
  hits: number[];
}

const store = new Map<string, Entry>();

// 2026-12-07 (security audit): keys were never removed, so every new
// source address left an entry behind for the life of the process. On
// a long-running server (the VPS, unlike short-lived serverless
// instances) that is slow unbounded memory growth an attacker can
// drive on purpose. Sweep expired keys periodically and cap the map.
const MAX_KEYS = 50_000;
const SWEEP_EVERY_MS = 60_000;
const LONGEST_WINDOW_MS =
  Math.max(...Object.values(BUCKETS).map((b) => b.windowSeconds)) * 1000;
let lastSweep = 0;

function sweep(now: number): void {
  if (now - lastSweep < SWEEP_EVERY_MS && store.size < MAX_KEYS) return;
  lastSweep = now;
  for (const [key, entry] of store) {
    const newest = entry.hits[entry.hits.length - 1];
    if (newest === undefined || newest < now - LONGEST_WINDOW_MS) {
      store.delete(key);
    }
  }
  // Still over the cap after expiry: drop oldest-inserted first.
  if (store.size > MAX_KEYS) {
    let excess = store.size - MAX_KEYS;
    for (const key of store.keys()) {
      store.delete(key);
      if (--excess <= 0) break;
    }
  }
}

function gc(now: number, windowMs: number, entry: Entry): void {
  // Drop hits outside the window. Mutates in place; cheap for the
  // small windows we use (< 1000 entries per key in any plausible
  // scenario).
  const cutoff = now - windowMs;
  while (entry.hits.length > 0 && entry.hits[0]! < cutoff) {
    entry.hits.shift();
  }
}

function snapshot(
  bucket: BucketName,
  key: string,
  consume: boolean,
): RateLimitResult {
  const cfg = BUCKETS[bucket];
  const now = Date.now();
  sweep(now);
  const windowMs = cfg.windowSeconds * 1000;
  const compoundKey = `${bucket}:${key}`;
  const entry = store.get(compoundKey) ?? { hits: [] };
  gc(now, windowMs, entry);

  const remainingBefore = cfg.limit - entry.hits.length;
  if (remainingBefore <= 0) {
    const oldest = entry.hits[0] ?? now;
    return {
      ok: false,
      remaining: 0,
      limit: cfg.limit,
      resetAt: oldest + windowMs,
    };
  }

  if (consume) {
    entry.hits.push(now);
    store.set(compoundKey, entry);
  }
  return {
    ok: true,
    remaining: consume ? remainingBefore - 1 : remainingBefore,
    limit: cfg.limit,
    resetAt: now + windowMs,
  };
}

export const memoryRateLimiter: RateLimiter = {
  name: "memory",
  async check(bucket: BucketName, key: string): Promise<RateLimitResult> {
    return snapshot(bucket, key, true);
  },
  async peek(bucket: BucketName, key: string): Promise<RateLimitResult> {
    return snapshot(bucket, key, false);
  },
};

/**
 * Phase 32.2.4  test-only reset of the in-memory window store.
 *
 * Exported because rate-limit tests must start from a known budget:
 * without it, whichever test file ran first would silently consume the
 * allowance and the next one's assertions would be meaningless. Never
 * called from application code (the guard test enumerates exported
 * Server Actions, not plain modules, and this file carries no
 * `"use server"` directive, so it is unreachable over the wire).
 */
export function __resetRateLimiterForTests(): void {
  store.clear();
}
