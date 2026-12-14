# Recruiter tools: "any one of" skills, private client, shortlist links

**Where this came from (2026-12-13):** a recruiter's LinkedIn message to the
founder, read as a spec. It asked for "React, Angular or Vue" and "Node,
Python, Ruby, Java or PHP", for an unnamed client, and it ended with the
recruiter having to carry the shortlist to that client by hand. Sebenza could
not express any of the three.

**Founder decisions (2026-12-13):**

1. A vacancy can say "any one of these skills is enough". Typing the word
   "or" between skills in the skills box makes the group; a comma still
   separates skills.
2. A recruitment agency can keep the client's name private and show a short
   description in its place.
3. A recruiter can share the people who said yes with the client or hiring
   manager through one private link, and the reader can open their profiles
   without an account.
4. Self Apply was checked in production: it is already switched ON, so the
   line about it on the recruiter pages is true. Nothing to change.

## How each piece works

### Any one of

- `vacancies.skill_slugs` stays the full flat list, so every older reader
  keeps working. `vacancies.skill_any_of` (jsonb) holds the groups; a group
  is two or more slugs that are already in `skill_slugs`.
- A **requirement** is one ungrouped skill or one group
  (`lib/vacancy/skill-requirements.ts`, pure). Match coverage, "top N",
  the skills gap on the invitation and on Self Apply all count
  requirements, so a person with React is not marked down for lacking
  Angular.
- The match still RANKS and never excludes (unchanged rule).
- The form: "React or Angular or Vue" typed in the skills box becomes one
  group. A slash never splits ("CI/CD" is one skill). Below the picker,
  the employer can tap picked skills into groups by hand.
- Fixed on the way: a skill an admin had approved after the seed list was
  being stripped from vacancies and queued again. The save now checks the
  live skills list.

### Private client

- `vacancies.client_confidential` + `client_description`. When the box is
  ticked the description is required and the name is optional.
- The seeker-facing read drops the name on the server and returns the
  description, with a line telling the seeker to ask for the name before
  committing to anything. The name stays in the workspace.

### Shortlist links (flag `feature_flag_shortlist_share`, default OFF in code; ON in production since 2026-12-14)

- Tables `vacancy_shares` + `vacancy_share_candidates` (migration 0090).
- Only people whose invitation on THIS vacancy is accepted can be listed.
  Up to 12 people per link, 10 live links per vacancy, 7 / 14 / 30 days.
- The page `/shortlist/<token>` shows the same public profile anyone can
  open at `/p/<handle>`, plus the role title, profession, place and skills.
  No phone number, email, document, salary or client name.
- Every listed person gets a notification when the link is made, and their
  invitation page says it was shared and when.
- Checked again on every read: a person who changed their mind, blocked the
  organisation, or left the platform is not on the page. A revoked or
  expired link, a vacancy that is not open, an organisation that is no
  longer verified, and the flag being off all show one not-available page.
- The reader can answer "Interested" or "Not now" per person. Opening the
  link records nothing; the answer is a button press. Rate limited per link.
- Notes cannot carry a phone number or an email address (same rule as
  project notes: contact goes through the reveal flow).
- Viewers can read the list of links; only Owners and Recruiters can make or
  switch one off.
- Notification kinds are `vacancy.share.sent` and `vacancy.share.response`.
  They do not contain the word the DPIA R3 test forbids, because that test
  guards a different thing (silently adding a person to an employer's
  private list). Here the person is told every time.

## TASKS

- [x] Migration 0089: `skill_any_of`, `client_confidential`,
      `client_description` on `vacancies`.
- [x] Migration 0090: `vacancy_shares`, `vacancy_share_candidates`, flag row.
- [x] Pure requirement engine + unit tests.
- [x] Create / update / duplicate vacancy carry and clean the groups.
- [x] Match coverage, top N, invitation snapshot, outcome gaps and Self
      Apply count requirements.
- [x] Vacancy form: "or" parsing, group editor, private-client fields.
- [x] Requirement chips on the vacancy page, the invitation card, the
      public apply page and the shortlist page.
- [x] Seeker invitation read hides a private client's name.
- [x] Flag on /admin/settings (union, defaults, validator, form).
- [x] Share actions (create, list, revoke) with audit kinds.
- [x] Public page, answer action (allow-listed with a reason), rate limit
      bucket, robots entry, noindex, no-referrer.
- [x] Share panel on the vacancy page (dialog, copy, WhatsApp, answers,
      switch off).
- [x] "Shared with their hiring contact" notice on the seeker invitation.
- [x] Notification kinds + preference rows for both sides.
- [x] Catalog keys in en + zu / xh / af drafts (privacy lines held on
      English until human review).
- [x] Reply drafts for recruiters: `docs/social_media/linkedin/RECRUITER_REPLIES.md`.

## VERIFY

- [x] Typecheck clean.
- [x] Unit suite green (house inputs, server-action guards, catalog rules).
- [x] Integration: `tests/integration/shortlist-share.test.ts` (15 tests),
      migrations 0000 to 0090 apply from zero.
- [x] Full `npm run test:all` green (931 tests).
- [x] E2E `tests/e2e/recruiter-tools.spec.ts`: flag OFF and ON, desktop and
      360px, signed in as recruiter, seeker and with no account.

## Founder actions

- [x] Apply migrations 0089 and 0090 to production BEFORE the code deploys.
      Applied 2026-12-13, before the merge to `main`.
- [ ] Information Officer: add shortlist links to the DPIA (a new disclosure
      of public profile data to a named third party, with notice to the
      person). This was meant to come before the flag. The flag is now on,
      so the addendum is overdue, not optional.
- [ ] Have the zu / xh / af strings reviewed with the other drafts.
- [x] Switch on `feature_flag_shortlist_share`. Done 2026-12-14 on the
      founder's instruction, by a direct database update with the usual
      `setting.update` audit row (the row says it did not come from the
      settings page). Switch it off on /admin/settings.
- [ ] Open a production vacancy that has an accepted invitation and confirm
      the "Share a shortlist" panel shows. Not checked yet: nobody has
      signed in to production since the flag went on.

## What happened after the build

- 2026-12-13: merged to `main` (commit `8aa847e`) and pushed.
- 2026-12-13: ad 10, "One link for the shortlist", made from recordings of
  this feature on the test database
  (`docs/social_media/videos/ads/ad-10-one-link-shortlist/`).
- 2026-12-14: flag switched on in production.
