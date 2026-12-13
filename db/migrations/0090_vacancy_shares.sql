-- 2026-12-13: shortlist links.
--
-- A recruiter or employer hands a short list of candidates on one
-- vacancy to somebody outside Sebenza (the client company, a hiring
-- manager) through an unguessable link. The page shows the same
-- redacted public profile anyone can open, plus the role. Only people
-- who accepted that vacancy can be listed, and each is told.
--
-- Ships dark: feature_flag_shortlist_share defaults to OFF.

CREATE TABLE IF NOT EXISTS vacancy_shares (
  id text PRIMARY KEY,
  vacancy_id text NOT NULL REFERENCES vacancies(id) ON DELETE CASCADE,
  organization_id text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  created_by_user_id text NOT NULL REFERENCES app_user(id),
  token text NOT NULL,
  recipient_label text,
  note text,
  expires_at timestamp NOT NULL,
  revoked_at timestamp,
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS vacancy_shares_token_uq
  ON vacancy_shares (token);

CREATE INDEX IF NOT EXISTS vacancy_shares_vacancy_idx
  ON vacancy_shares (vacancy_id);

CREATE TABLE IF NOT EXISTS vacancy_share_candidates (
  share_id text NOT NULL REFERENCES vacancy_shares(id) ON DELETE CASCADE,
  invitation_id text NOT NULL REFERENCES vacancy_invitations(id) ON DELETE CASCADE,
  position integer NOT NULL DEFAULT 0,
  sender_note text,
  client_response text,
  client_responded_at timestamp,
  PRIMARY KEY (share_id, invitation_id)
);

CREATE INDEX IF NOT EXISTS vacancy_share_candidates_invitation_idx
  ON vacancy_share_candidates (invitation_id);

INSERT INTO platform_settings (key, value)
  VALUES ('feature_flag_shortlist_share', 'false'::jsonb)
  ON CONFLICT (key) DO NOTHING;
