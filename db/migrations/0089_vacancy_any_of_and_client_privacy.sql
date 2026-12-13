-- 2026-12-13: two additions to a vacancy.
--
-- 1. skill_any_of: "any one of" skill groups. A role that accepts
--    "React, Angular or Vue" has ONE requirement there, not three. Each
--    inner list names two or more slugs already present in skill_slugs
--    (the flat list stays the full list, so demand and display readers
--    are unchanged). Empty list = every skill counts on its own, which
--    is exactly how every existing vacancy behaves.
--
-- 2. client_confidential + client_description: a recruitment agency
--    may keep its client's name private until a candidate is
--    interested. While client_confidential is true, seeker-facing and
--    public reads carry client_description ("a global sports-technology
--    company") and never the client's name, city or linked organisation.

ALTER TABLE vacancies
  ADD COLUMN IF NOT EXISTS skill_any_of jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE vacancies
  ADD COLUMN IF NOT EXISTS client_confidential boolean NOT NULL DEFAULT false;

ALTER TABLE vacancies
  ADD COLUMN IF NOT EXISTS client_description text;
