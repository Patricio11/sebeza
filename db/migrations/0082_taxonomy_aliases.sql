-- "Also known as" names for skills and professions.
-- A seeker who types "fast-moving consumer goods" must land on the same
-- skill as one who typed "FMCG"; "HR Officer" must land on the canonical
-- profession. Admins record the aliases on /admin/taxonomy; matching
-- ignores case and symbols.

ALTER TABLE skills      ADD COLUMN IF NOT EXISTS aliases text[] NOT NULL DEFAULT '{}'::text[];
ALTER TABLE professions ADD COLUMN IF NOT EXISTS aliases text[] NOT NULL DEFAULT '{}'::text[];
