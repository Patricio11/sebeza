-- 2026-12-09: one follow-up about an unfinished profile.
--
-- The day-after nudge (0077, profile_complete_notified_at) is sent once.
-- After it, nothing prompted a person whose profile was still missing
-- the things an employer reads first. This marker records the ONE
-- follow-up a profile may ever receive, whether it came from the daily
-- job (cron profile-followup) or from an administrator's town update on
-- /admin/outreach. NULL = never sent.

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS profile_followup_sent_at timestamp;
