/**
 * 2026-12-07 (security audit, C10): database-backed sliding-window
 * rate limiter.
 *
 * The in-memory limiter counts per PROCESS. With two app processes (or
 * many serverless instances) every one of them allows the full budget,
 * and a restart forgets all counts. This one keeps a row per counted
 * hit in `rate_limit_hits`, so the budget is shared by every process
 * and survives restarts.
 *
 * Cost: one round trip per check (count and insert in a single
 * statement), one per peek. Only actions call it (sign-in, sign-up,
 * reveal, uploads, exports), never ordinary page views.
 *
 * Fails OPEN to the in-memory limiter when the database errors: a
 * database hiccup must never lock everybody out of signing in.
 */

import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { memoryRateLimiter } from "./memory";
import { BUCKETS, type BucketName, type RateLimitResult, type RateLimiter } from "./types";

const PURGE_EVERY_MS = 10 * 60 * 1000;
const LONGEST_WINDOW_SECONDS = Math.max(
  ...Object.values(BUCKETS).map((b) => b.windowSeconds),
);
let lastPurge = 0;

function rowsOf<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  const rows = (result as { rows?: unknown } | null)?.rows;
  return Array.isArray(rows) ? (rows as T[]) : [];
}

function purgeSometimes(): void {
  const now = Date.now();
  if (now - lastPurge < PURGE_EVERY_MS) return;
  lastPurge = now;
  // Fire and forget: the purge is housekeeping, never part of a request.
  void getDb()
    .execute(
      sql`DELETE FROM rate_limit_hits
          WHERE hit_at < now() - make_interval(secs => ${LONGEST_WINDOW_SECONDS}::int)`,
    )
    .catch(() => {});
}

interface Row {
  hits: number | string;
  oldest_age: number | string | null;
  inserted: number | string;
}

async function snapshot(
  bucket: BucketName,
  key: string,
  consume: boolean,
): Promise<RateLimitResult> {
  const cfg = BUCKETS[bucket];
  const windowMs = cfg.windowSeconds * 1000;
  const compoundKey = `${bucket}:${key}`.slice(0, 400);

  // Count and (when within budget) insert in ONE statement. Two
  // requests racing can both slip in at the very edge of the budget;
  // an overshoot of one is acceptable for a throttle.
  const result = consume
    ? await getDb().execute(sql`
        WITH recent AS (
          SELECT count(*)::int AS hits,
                 extract(epoch FROM (now() - min(hit_at))) AS oldest_age
          FROM rate_limit_hits
          WHERE key = ${compoundKey}
            AND hit_at > now() - make_interval(secs => ${cfg.windowSeconds}::int)
        ),
        ins AS (
          INSERT INTO rate_limit_hits (key, hit_at)
          SELECT ${compoundKey}, now() FROM recent
          WHERE recent.hits < ${cfg.limit}::int
          RETURNING 1
        )
        SELECT recent.hits, recent.oldest_age,
               (SELECT count(*)::int FROM ins) AS inserted
        FROM recent`)
    : await getDb().execute(sql`
        SELECT count(*)::int AS hits,
               extract(epoch FROM (now() - min(hit_at))) AS oldest_age,
               0 AS inserted
        FROM rate_limit_hits
        WHERE key = ${compoundKey}
          AND hit_at > now() - make_interval(secs => ${cfg.windowSeconds}::int)`);

  const row = rowsOf<Row>(result)[0];
  const hits = Number(row?.hits ?? 0);
  const now = Date.now();
  purgeSometimes();

  if (hits >= cfg.limit) {
    const oldestAgeMs = Number(row?.oldest_age ?? 0) * 1000;
    return {
      ok: false,
      remaining: 0,
      limit: cfg.limit,
      resetAt: now + Math.max(0, windowMs - oldestAgeMs),
    };
  }
  const remainingBefore = cfg.limit - hits;
  return {
    ok: true,
    remaining: consume ? remainingBefore - 1 : remainingBefore,
    limit: cfg.limit,
    resetAt: now + windowMs,
  };
}

let warned = false;
function warnOnce(e: unknown): void {
  if (warned) return;
  warned = true;
  // eslint-disable-next-line no-console
  console.error(
    "[rate-limit] database store failed, using in-memory counts for now:",
    e instanceof Error ? e.message : e,
  );
}

export const postgresRateLimiter: RateLimiter = {
  name: "postgres",
  async check(bucket, key) {
    try {
      return await snapshot(bucket, key, true);
    } catch (e) {
      warnOnce(e);
      return memoryRateLimiter.check(bucket, key);
    }
  },
  async peek(bucket, key) {
    try {
      return await snapshot(bucket, key, false);
    } catch (e) {
      warnOnce(e);
      return memoryRateLimiter.peek(bucket, key);
    }
  },
};
