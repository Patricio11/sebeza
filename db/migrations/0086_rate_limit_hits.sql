-- 2026-12-07 (security audit, C10): rate-limit counts move from process
-- memory into the database.
--
-- In memory, every app process kept its own counts: two processes (or
-- every serverless instance) each allowed the full budget, and a restart
-- forgot everything. One shared table makes the limits hold no matter
-- how many processes serve the site.
--
-- One row per counted hit. `key` is "<bucket>:<identity>" where the
-- identity is a source address or an internal id, never an email
-- address. Rows older than the longest window (24 hours) are purged by
-- the limiter itself.

CREATE TABLE IF NOT EXISTS rate_limit_hits (
  key    text NOT NULL,
  hit_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS rate_limit_hits_key_hit_at_idx
  ON rate_limit_hits (key, hit_at);

CREATE INDEX IF NOT EXISTS rate_limit_hits_hit_at_idx
  ON rate_limit_hits (hit_at);
