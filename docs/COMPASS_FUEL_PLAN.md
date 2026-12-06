# Compass fuel: blended demand + reviewed catalogue growth (2026-08-18)

**Founder go-ahead** after the real-user "unclear what compass does" feedback (explainer
shipped separately). Two builds, in order:

**A. Blended demand signal.** Today compass demand = `search_events` only → cold-start-thin.
Blend three REAL signals with weights: employer searches (freshest, weight 1.0) + open
vacancies' `skill_slugs` (strongest intent, weight 1.5 per vacancy) + confirmed placements'
vacancy skills (proven hiring, weight 2.0, 180-day window). Below a volume floor
(< MIN_LOCAL_SIGNALS = 5 weighted events for the seeker's province+profession), fall back to
the NATIONAL aggregate for the profession, honestly labelled in the UI ("based on national
patterns  not enough employer activity near you yet"). Never fabricate local precision
(No-Flash of data honesty). Same blending for the demand-pulse province lines only if trivial;
otherwise compass-only this phase.

**B. Catalogue growth pipeline.** Living Learning Catalog has 49 rows (target ~750).
AI-drafted, ADMIN-APPROVED  reuse the curriculum-queue pattern: a "Draft catalogue entries"
action on /admin/learning-paths (admin picks skill slugs → LLM drafts SA-grounded entries:
provider, cost band, SETA/TVET/free routes, duration) → drafts land in a review list →
admin edits/approves/rejects → only approved rows join the catalog. Requires an active LLM
provider on /admin/llm; the draft action is admin-only (no seeker-facing AI). Follow the
llm_providers posture; audit kind `catalog.draft` + `catalog.approve`.

## TASKS
- [x] A1: `db/queries/career-compass.ts`  blended demand CTE (searches + vacancies +
      placements, weighted), province+profession scoped, 180-day window
- [x] A2: national fallback below MIN_LOCAL_SIGNALS + `demandBasis: "local" | "national"`
      in the compass payload
- [x] A3: UI label on /dashboard/grow when basis = national (4 locales)
- [x] A4: unit/integration tests  weight math, floor trigger, national fallback
- [x] B1: `catalog_drafts` table (or reuse curriculum-queue shape) + migration
- [x] B2: admin draft action (LLM, admin-only, audited) + review/approve/reject UI on
      /admin/learning-paths
- [x] B3: approved rows insert into the living catalog; E2E admin-smoke route intact
- [x] B4: tests + typecheck + suites green; TO_START + memory updates

## VERIFY
- [x] Harness: basis behaviour pinned by tests/integration/compass-blended-demand.test.ts
      (local once province signal passes the floor; national label rendered when not)
- [x] Admin drafts → approve → entry appears in a seeker's compass learning paths
- [x] role-arcs + admin-smoke green desktop + 360px

## B implementation anchors (surveyed 2026-08-18)
- `learning_paths` columns to draft: title, provider, providerKind (seta|tvet|university|open…),
  cost (free|subsidised|paid), costNote, outcome, durationWeeks, unlocksSkills (LABELS
  jsonb), national, url (null honest), sortOrder. Approved drafts insert with
  `sebenzaReviewed: false` + `lastVerifiedAt: null` until the admin verifies links.
- LLM posture: mirror `lib/llm/curriculum.ts` `suggestModuleSkills` gates (admin caller,
  kill-switch `feature_flag_llm_curriculum_enabled` REUSED  same admin drafting family,
  no new flag; provider infra from llm_providers; telemetry skip() pattern). Input = skill
  labels only (no PII surface).
- New table `catalog_drafts` (migration 0068): id, skillSlugs text[], payload jsonb (the
  drafted entry fields), state pending|approved|rejected, rawModel text, createdByUserId,
  resolvedByUserId, resolvedAt, adminNote, createdAt. Audit kinds `catalog.draft` +
  `catalog.approve` + `catalog.reject`.
- UI: section atop /admin/learning-paths (LearningPathsManager page)  "Draft with AI"
  (ComboboxField multi skill pick → action) + pending drafts list with inline edit of
  payload fields before Approve.

## Notes
- Phase 22 (coach safety) is SHIPPED  unrelated gate; coach ON needs founder to verify
  crisis resources (/admin/crisis-resources) + ack on /admin/llm. Not part of this plan.

## 2026-12-06 addendum: one next step, honest demand

Founder call after the skill-growth audit: the page was too tall (fourteen
sections), told people to "learn" skills they use every day, and called
anonymous searches "what employers search for".

### TASKS
- [x] Demand honesty: `search_events.actor_org_id` is written for verified
      employers on public /search (it was always null there); the compass
      counts only rows that carry it; the province rail is employer + province
      + window scoped and hidden when empty.
- [x] The 185 seeded demand rows (173 `srch_city_*`, 12 `srch_demo-*`) deleted
      from production (guarded statement, exact count, JSON backup kept by
      the founder's operator).
- [x] "I already have this" (`lib/seeker/have-skill.ts`): one tap, self-attested
      at level 3, never overwrites an existing row, respects the 30-skill cap,
      validated against the LIVE skills table.
- [x] Page rebuilt as readiness header + four tabs (`?tab=`), panels rendered by
      the server and switched on the client with no request.
- [x] Readiness replaces rank as the headline; rank shows only at pool >= 10.
- [x] Readiness ring per level, weekly goal (2 steps) + streak from the seeker's
      own learning items (`lib/seeker/weekly-progress.ts`), level-complete state.
- [x] `DEFAULT_PROVE_IT` in `lib/blueprints/catalogue.ts`: a plain "how to prove
      it" for 56 skills covering the roles real seekers hold.
- [x] Student sections folded; electives hidden when graduation is this month.
- [x] Catalog keys in en + zu/xh/af drafts (pending human review).
- [ ] Founder: turn on `feature_flag_role_blueprints` on /admin/settings once
      this build is live (the ring and the route need it).
- [ ] Founder: draft and approve learning paths for cashier, admin clerk and
      retail skills on /admin/learning-paths, then turn on
      `feature_flag_learning_paths` so "How to learn it" names a real course.
- [ ] Other readers of `search_events` still count every search: /insights,
      `db/queries/analytics.ts`, `city-demand.ts`, `curriculum.ts`,
      `student-lane.ts`, `lib/seeker/demand-pulse.ts`, `lib/analytics/export.ts`.

### VERIFY
- [x] `tests/integration/compass-have-skill.test.ts` + `lib/seeker/weekly-progress.test.ts`
- [x] Full vitest suite green (674), typecheck + lint clean
- [x] Docker harness walkthrough at 360px and 1280px, English and isiZulu
- [ ] Playwright E2E suite (not re-run in this pass)
