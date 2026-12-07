-- 2026-12-07: where a new account came from (first touch of the visit).
-- Coarse by design: referring HOST, campaign tags, first path. One row
-- per account, removed with the account.
CREATE TABLE IF NOT EXISTS "signup_sources" (
  "user_id" text PRIMARY KEY REFERENCES "app_user"("id") ON DELETE CASCADE,
  "referrer_host" text,
  "utm_source" text,
  "utm_medium" text,
  "utm_campaign" text,
  "utm_content" text,
  "landing_path" text,
  "created_at" timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "signup_sources_created_idx" ON "signup_sources" ("created_at");
