-- 2026-12-08: reminders for an unconfirmed email address.
--
-- Sign-in requires a confirmed address and the first confirmation link
-- lasts 24 hours, so anyone who misses that one email is locked out with
-- no prompt to get a new link. Two markers on the account:
--
--   verification_reminded_at    the ONE automatic reminder (cron
--                               verify-email-reminder). NULL = never.
--   verification_admin_sent_at  the last time an administrator sent a
--                               fresh link from /admin/users.

ALTER TABLE app_user
  ADD COLUMN IF NOT EXISTS verification_reminded_at timestamp;

ALTER TABLE app_user
  ADD COLUMN IF NOT EXISTS verification_admin_sent_at timestamp;

-- The reminder job and the admin "not confirmed" filter both read only
-- the unconfirmed rows, which stay a small fraction of the table.
CREATE INDEX IF NOT EXISTS app_user_unconfirmed_created_idx
  ON app_user (created_at)
  WHERE email_verified = false AND deleted_at IS NULL;
