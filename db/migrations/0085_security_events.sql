-- 2026-12-07: security event log (the /admin/security page reads it).
--
-- What lands here: failed and throttled sign-ins, failed second-factor
-- codes, signed-in users reaching for a workspace they have no role
-- for, unauthorised calls to the scheduled-job endpoints, scanner
-- probes for files this app does not have, admin sign-ins, and a
-- heartbeat per scheduled job.
--
-- One row per (kind, source, subject, hour): repeats inside the hour
-- bump `count` and `last_at` rather than adding rows, so a flood of
-- attempts cannot grow the table without bound.
--
-- POPIA: the source IP address is kept in the clear because blocking an
-- attacker needs the address itself. Rows are purged after 90 days by
-- the recorder. Email addresses are never stored, only a truncated hash.

CREATE TABLE IF NOT EXISTS security_events (
  id            text PRIMARY KEY,
  dedupe_key    text NOT NULL,
  kind          text NOT NULL,
  severity      text NOT NULL DEFAULT 'low',
  first_at      timestamp NOT NULL DEFAULT now(),
  last_at       timestamp NOT NULL DEFAULT now(),
  count         integer NOT NULL DEFAULT 1,
  ip            text,
  user_agent    text,
  path          text,
  actor_user_id text,
  subject_hash  text,
  meta          jsonb
);

CREATE UNIQUE INDEX IF NOT EXISTS security_events_dedupe_idx ON security_events (dedupe_key);
CREATE INDEX IF NOT EXISTS security_events_last_at_idx ON security_events (last_at);
CREATE INDEX IF NOT EXISTS security_events_kind_last_at_idx ON security_events (kind, last_at);
CREATE INDEX IF NOT EXISTS security_events_subject_idx ON security_events (subject_hash, last_at);
