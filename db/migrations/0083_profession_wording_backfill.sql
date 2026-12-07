-- Fair matching, part 2 (follows 0082).
-- 1. Profiles whose profession is a canonical label written differently
--    ("admin clerk.", "CASHIER") take the canonical label. Idempotent.
-- 2. An index on the normalised wording, the exact expression search and
--    the vacancy match now compare, so the lookup stays fast as the
--    register grows.

UPDATE profiles AS p
SET profession = pr.label
FROM professions AS pr
WHERE regexp_replace(lower(p.profession), '[^a-z0-9]+', '', 'g')
    = regexp_replace(lower(pr.label), '[^a-z0-9]+', '', 'g')
  AND p.profession <> pr.label;

CREATE INDEX IF NOT EXISTS profiles_profession_norm_idx
  ON profiles ((regexp_replace(lower(profession), '[^a-z0-9]+', '', 'g')));
