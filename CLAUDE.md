@AGENTS.md

# Sebenza  agent context

**Working name:** Sebenza · South African National Talent-Intelligence Platform.
**Companion docs (read together, always):**
- `docs/TO_START_EVERY_SESSION.md`  non-negotiable rules + tone + current state.
- `docs/ROADMAP.md`  phased build plan (Phase 0 → 34; all shipped except 14, which is partnership-gated).
- `docs/UX_UI_SPEC.md`  design system + screen-by-screen.

**Current state (2026-08-19): LIVE, DB-BACKED, shipped through Phase 34, the post-34 polish wave,
and the 2026-08 operations wave (org gate, storage, verification, compass, projects).**
Postgres (Neon) + Drizzle, 71 migrations (0000→0070), Better Auth sessions, ~510-test vitest suite
(313 unit / 167 integration / 30 compliance) + 31 Playwright E2E specs (desktop + 360px), 20 cron jobs.

**2026-08 operations wave (docs: ORG_ONBOARDING_GATE_PLAN, SELFIE_VERIFICATION_PLAN, COMPASS_FUEL_PLAN,
PROFILE_PROJECTS_PLAN, MOBILE_FIXES_2026_08_19, COACH_LAUNCH_CHECKLIST):**
- **Org onboarding gate** (0066): the employer WORKSPACE route group is hard-gated until an org is
  approved; the KYC document checklist is ADMIN-MANAGED (`org_document_requirements`); vetting emails
  fan out unconditionally (submission receipt, admin alert, approved w/ sign-in CTA, rejected, changes).
  New employer pages go INSIDE `(workspace)` unless reachable pre-approval.
- **Storage is S3 only** (`lib/storage/backend.ts` is THE seam): S3 or any S3-compatible host,
  configured on /admin/integrations (Save → Test → Enable). **Supabase Storage and the env fallback
  were REMOVED 2026-08-20** after every stored object was confirmed to be in S3; there is no second
  vendor and no `SUPABASE_*`. Read paths must gate on `isStorageAvailable()`, never a vendor env var.
  Photos are re-encoded to **WebP** (EXIF/GPS stripped, 1600px cap, 256px thumb); documents/IDs/CVs are
  NEVER re-encoded. CVs accept PDF + Word. `lib/storage/keys.ts` holds thumb-key helpers.
- **Verification** (0067): the profile badge answers ONE question, "is this a real person?", and derives
  from `selfie_verified_at` ALONE (in-browser MediaPipe liveness; no biometric data server-side).
  Qualification verification is a separate claim shown on the qualification row; **evidence uploads are
  retired** (self-declared). Flag `feature_flag_selfie_verification`.
- **Compass** (0068/0069): demand blends searches ×1.0 + open-vacancy skills ×1.5 + placements ×2.0 with
  an honest national fallback (`demandBasis`); catalogue grows via **AI drafts an admin approves** on
  /admin/learning-paths; the **Coach's read** narrates a seeker's own data with NO free-text input
  (coach flag family, cached in `compass_reads`).
- **Taxonomy aliases + queue hygiene (2026-12-07, migration 0082):** `skills.aliases` and
  `professions.aliases` hold admin-recorded "also known as" names. Matching ignores case,
  spaces and symbols everywhere (`normalizeSkillText`). A typed profession is stored as its
  canonical label when a label or alias matches (`lib/taxonomy/profession-normalize.ts`,
  `lib/taxonomy/aliases.ts`), so nobody is missed by search over wording. Merge remembers the
  submitter's wording as an alias by default; Promote has an "Also known as" field. Never add
  a seeker-facing "is this an acronym?" toggle (founder + agreed: friction). Placeholders
  ("N/A", "None") are refused at save and never queued; do NOT add "None" as a profession.
  A profile save supersedes that seeker's other pending profession rows (autosave used to
  queue half-typed text). Any profession row can be split, with admin-edited parts; never
  auto-split on "and" or a comma ("Health and Safety Officer" is one profession).
  Search and the vacancy match compare NORMALISED wording against every alias of the picked
  profession (`professionMatchKeys` in `db/queries/profiles.ts`, index + backfill in 0083), so
  never write `lower(p.profession) = lower(x)` again. Built-in everyday aliases live in
  `CURATED_PROFESSION_ALIASES` (true equivalents only; a test proves none collide).
- **Compass, 2026-12-06 rebuild (supersedes the demand line above where they differ):** only a
  search with `actor_org_id` (a verified employer) is demand, on EVERY reader (compass, /insights,
  city demand, curriculum, demand pulse). The page is a readiness header + four client tabs
  (`?tab=`); new content goes inside a tab. "I already have this" (`lib/seeker/have-skill.ts`),
  weekly goal, and the **Quick check** (`lib/blueprints/practice.ts`: static practice questions,
  nothing stored, no LLM). Recommendation sentences render from `detailParts` message keys
  (`seekerDash.grow.detail.*`); `detail` is the English fallback only. Catalogue: approving a
  draft REFUSES skill names that are not in the skills list (a mismatched name never surfaces),
  and /admin/learning-paths shows which needed skills have no course.
- **Work & projects** (0070): links and/or up to 5 WebP images per project with a contribution note,
  DELIBERATELY outside completeness + ranking. Flag `feature_flag_seeker_projects`.
- **Production lessons that bite (all now guarded):** `backdrop-filter`/`transform` create a containing
  block for `position: fixed` DESCENDANTS (the mobile drawer must PORTAL to body); production CSP needs
  `'wasm-unsafe-eval'` for WebAssembly (MediaPipe hung forever without it); a raw `= ANY(...)` fragment
  holding a JS array breaks on the Neon driver only (use `inArray`); crawler hits on the search-box template
  polluted national demand (`lib/search/term-filter.ts` guards write AND read).
- **`lib/ui/house-inputs.test.ts` fails the suite** on any raw `<select>`, any `<input type="date">`, or
  any em-dash under app/components/lib/db/messages/docs/tests.
Post-34 wave (2026-07-30 → 08-15, plan docs in docs/): profile LANGUAGES (spoken + written levels,
migration 0064, counts in completeness via the ONE shared engine - keep recompute paths in parity);
suggestion APPROVAL LOOP (promote/merge backfills the suggester's profile + notifies via
`taxonomy.suggestion.approved`; skills were the gap); /marketing explainer funnel
(docs/MARKETING_PAGE_COPY.md is copy-of-record; live stats only); branded 404 + `[...rest]`
catch-all + global-error; admin smoke gate `tests/e2e/admin-smoke.spec.ts` (extend its route list
when adding admin pages); 17 private colleges in the institutions taxonomy.
**House rules added: NO em-dashes anywhere users or the founder read (AI tell); never call
`toLocaleDateString()` without an explicit locale in SSR'd components - use `formatDateZA()`
(lib/utils; React #418 class); plan docs use `- [ ]` checkbox TASKS/VERIFY ticked as they land.**
Phase 34 (Self Apply, plan `docs/PHASE_34_SELF_APPLY_PLAN.md`): per-vacancy public apply link,
SHIPS DARK behind `feature_flag_vacancy_self_apply` + per-vacancy toggle. Self-applications ride
`vacancy_invitations` via the new `origin` column (born `accepted`, "Self-applied" chip; employer
vets via existing review/shortlist; accept-rate strips EXCLUDE them). `lib/vacancy/public.ts` is
the deliberate 9.8.8 public carve-out  its anonymous payload type structurally cannot carry
salaryBand (source-level test). D4: the audited apply confirmation IS the consent act; no
`vacancy_matching` requirement for seeker-initiated applications. New-user funnel records the
application AT SIGN-UP. **`components/ui/BrandDialog.tsx` is the house modal primitive**  use it
for every new dialog. E2E flag-ON verified on the Docker harness only  NEVER flip platform flags
on the shared Neon DB (it IS prod).
Phase 32 (security remediation, plan `docs/PHASE_32_SECURITY_HARDENING_PLAN.md`, DPIA addendum R-27):
**a `"use server"` export is a PUBLIC HTTP endpoint**  `lib/security/server-action-guards.test.ts`
fails the build on any unguarded Server Action (allowlist entries must justify being public).
Suspension/erasure/password-reset/2FA-reset revoke sessions; DAL fails closed on moderation state;
auth rate limits in `lib/rate-limit` (signin/2fa-verify keyed per IP and counting FAILURES only 
`peek` up front, `enforce` on the failure path  so shared-IP offices/CGNAT never lock out; per-email
keying is a lockout weapon, never use it); open redirects closed via `safeInternalPath`; welcome
email (role-aware, POPIA §18 consent restatement) fires from `afterEmailVerification`. Known gap: no
persisted user locale → transactional email is English-only.
Phase 33 (SEO): metadata/JSON-LD/social previews; Vercel `<Analytics/>`+`<SpeedInsights/>` in the
locale layout render ONLY when `process.env.VERCEL === "1"` (they 404 anywhere else  keep the gate).
Phase 31 (data minimisation, plan `docs/PHASE_9_19_PLAN.md`): ID/passport collection DORMANT by
default (`feature_flag_id_verification_enabled` OFF; ack-gated on /admin/verifications; collection
actions hard-refuse, removal never gated). Nationality = ONE picker for everyone (default ZA, no
citizen question); `is_citizen` DERIVED server-side (`code === "ZA"`); labels derive from the ISO
code (free text retired). Responsible party: Yetotec (Pty) Ltd. Nothing user-facing renders mock data
(Phase 23 truth pass); `lib/mock/` survives only as seed source, taxonomy-constant fallback, pure
helpers, and test fixtures. Showcase login accounts: `docs/SHOWCASE_ACCOUNTS.md`.
Phase 28: installable PWA (`app/manifest.ts`, brand icons, minimal offline-only service worker in
`public/sw.js`) + floating mobile bottom nav w/ More sheet (`components/layout/MobileBottomNav.tsx`,
`mobilePrimary` flags in the nav configs) replacing the old mobile top tab strip on all dashboards.
Phase 29: optional `positions` headcount on vacancies (+"Select top N" on the match page) and the
seamless /search invite funnel  public multi-select (localStorage, survives sign-in), viewer-gated
dialog (sign-in / verify-org / vacancy picker), `bulkInviteByHandles`, `?returnTo=` create-vacancy
detour guarded by `lib/nav/safe-internal-path`.

## Non-negotiable rules (summary  full text in docs/TO_START_EVERY_SESSION.md)
1. **No-Flash.** Works on a low-end Android over 3G. JS budget ~150KB on key routes.
2. **Location-Not-Nationality.** Matched by residence + skill. Nationality shown, never a gate.
3. **POPIA-First.** Consents (9 purposes), persistent audit log, field-level encryption, soft-delete.
4. **Redaction.** Public/search payloads never include IDs, documents, raw contact.
5. **Verification-Honesty.** Default `unverified`. Badges reflect reality  never lie.
6. **Status-Freshness.** Stale statuses (≥90d) down-ranked + flagged.
7. **Placement-Truth.** A hire counts only when confirmed via the platform.
8. **Testing discipline.** Nothing is "done" until `test:all` + E2E (both flag states, desktop +
   360px) are green and migrations apply clean from zero. Ship-dark: new seeker features go behind
   default-OFF feature flags on /admin/settings.

## Aesthetic  "Civic Editorial"
Fraunces (display) × Hanken Grotesk (body); warm paper/ink + institutional teal + one ochre accent.
Editorial layouts, thick rules, all-caps tracked eyebrows, tabular numerals. NOT a SaaS card grid.

## Stack (pinned)
- Next.js 16.2.12 (App Router, no `src`, Turbopack) · React 19.2.4 · TS strict + noUncheckedIndexedAccess.
- Tailwind v4 (tokens in `app/globals.css` @theme) · next-intl 4.12 (en base; zu/xh/af deepMerge fallback).
- Drizzle ORM 0.45 + Postgres (Neon serverless driver; `DATABASE_DRIVER=postgres-js` for local/Docker).
- Better Auth 1.6 (sessions, email verification, 2FA TOTP; prod admins hard-require 2FA).
- AWS S3 object storage (private bucket, presigned URLs, admin-configured) · nodemailer SMTP (`EMAIL_TRANSPORT=smtp|console`).
- Recharts 3.8 (insights only) · Lucide · clsx + tailwind-merge `cn()`.

## Architecture (what actually matters now)
- **DB is the source of truth.** Pages call `db/queries/*` directly. The old `lib/data/provider.ts`
  seam survives only for landing/insights/search/profile reads; it defaults to `db` and THROWS on
  `mock` in production.
- **`lib/audit/logAccess()`** wraps every PII-touching path (~70 audit kinds, persistent table).
- **Auth:** `lib/auth/dal.ts` (`verifyRole`/`verifyAdmin`/`verifyOrgVerified`/`verifyGov`).
- **Feature flags:** `lib/admin/settings.ts` SettingKey + DEFAULTS; toggles on /admin/settings.
  Adding a key requires: the union + DEFAULTS + settings-actions validator map + its z.enum list.
- **Crypto:** `lib/crypto` AES-256-GCM, key-id prefix (`SEBENZA_ENCRYPTION_KEY` env; KMS still future).
- **Integrations:** /admin/integrations (Phase 25)  SMS/WhatsApp/Email creds encrypted in DB with
  env fallback; LLM providers on /admin/llm (same posture); DB/Storage are env-only + health cards.
- **AI Coach safety (Phase 22):** the seeker LLM coach is OFF by default; enabling is ack-gated on
  /admin/llm and requires verified crisis resources (/admin/crisis-resources). Distress screening
  runs BEFORE any provider call. Never weaken this path.
- **Migrations:** hand-written idempotent SQL in `db/migrations/` + `meta/_journal.json` (idx must
  stay contiguous). The test harness migrates from zero on every vitest run.

## Commands
```bash
npm run dev          # local dev (Turbopack)
npm run build        # production build
npm run typecheck    # tsc --noEmit
npm run lint
npm run db:migrate   # apply migrations      db:seed  db:studio  db:generate
npm run test         # vitest unit
npm run test:all     # typecheck + lint + full vitest (unit/integration/compliance)
npm run test:e2e     # Playwright (Docker test Postgres + .env.test.local)
```

## Environment (see `.env.example` for the full annotated list)
- `SEBENZA_DATA_PROVIDER`  defaults to `db`; `mock` is dev/test-only (throws in prod).
- `DATABASE_URL` (+ optional `DATABASE_DRIVER=postgres-js`) · `SEBENZA_ENCRYPTION_KEY` (base64, 32B).
- `BETTER_AUTH_SECRET` · `CRON_SECRET` (every cron route fails closed without it).
- Storage: configured on /admin/integrations (no env vars) · SMTP: `EMAIL_TRANSPORT`, `SMTP_*`.

## When in doubt
Rule wins over instinct. If a "wow" instinct conflicts with No-Flash, POPIA-First, or
Verification-Honesty, the rule wins. Read `docs/TO_START_EVERY_SESSION.md` again.

## AI drafts and review dialogs (2026-12-07)

- Every admin "draft with AI" screen follows one flow: say what is happening while the model works, then put the result in a **"Drafts waiting for your review"** list on the same page (new rows tagged New), and open each draft in the wide review dialog. Never leave a bare one-line notice or an unlabelled card under the button.
- `BrandDialog maxWidth="wide"` is the review workspace (about 80% of the screen on md+, nearly full height on phones, pinned header and footer, close button). Use it for anything the admin must read, edit and then decide on.
- `components/feature/admin/LearningPathFields.tsx` is the one labelled course form (live paths and AI course drafts). Skills come from the taxonomy picker, never a comma-separated text box.
- Blueprint batches run client-side, one `requestBlueprintDraft` per profession, with live per-profession status and the failure reason; `fatal` stops the batch. The page lists every profession's pending draft, not only the selected one.
- `updateLearningPath(id, input, { verify: true })` saves and stamps verification in one write. A plain save never touches `lastVerifiedAt`.
- E2E: the page can hold other dialogs (cookie banner, mobile nav sheet); target the review dialog with `[role="dialog"][aria-labelledby]`.

## House star, not sparkles (2026-12-07)

- Never import lucide's `Sparkles` (or `Sparkle`, `WandSparkles`): the cluster reads as a generic "AI inside" badge. Use `SebenzaStar` from `components/ui/SebenzaStar.tsx`, the four-point compass star. It is built with `createLucideIcon`, so it takes the same props and satisfies `LucideIcon`.

## Reach: front doors, directory, sign-up source (2026-12-07)

Built after the Rustenburg finding (47 of 80 seekers from one town via a share burst, 2 employer accounts, no public employer page).

- **Sign-up source** (`lib/attribution/`, table `signup_sources`, migration 0084): first touch = referring HOST + utm tags + first path, nothing personal. Held in memory; persisted to sessionStorage only with analytics consent. `recordSignupSource` never throws. Admin overview card "Where sign-ups come from" reads `signupSourceSummary`. New channels go in `channelOf` (mail rules before the Google rule).
- **Front doors**: `/employers` and `/recruiters` (one component, `components/feature/audience/AudienceLanding.tsx`). Counts are live from the register, never typed. Every step must describe something switched ON today (a feature whose flag is off is not mentioned; Self Apply and shortlist links are both ON in production as of 2026-12-14). CTAs go to `/sign-up/employer`.
- **Directory**: `/talent`, `/talent/in/<city-slug>`, `/talent/<profession-slug>`, all fed by `db/queries/talent-directory.ts`. A page exists only for a taxonomy town or approved profession with `DIRECTORY_MIN` (5) searchable people; the sitemap lists exactly those. Listings call `searchProfiles(..., { recordEvent: false })` so they never count as employer demand. Public pages stream, so a missing page is the not-found screen plus noindex, not a 404 status.
- **robots**: `/employer$` (exact) not `/employer` (prefix), or `/employers` gets blocked. Check any new public path against `PRIVATE_PATHS` prefixes.
- **Job-hunter hint** on `/search` (`lib/search/job-hunt.ts`): shown for job-hunt wording or a typed query with no results; never to employer, admin or gov viewers.
- **Share card** on the seeker dashboard (`lib/attribution/share.ts`): the link names the channel and the sharer's town slug only, never the person.
- `/search` filters are validated against known values before use; do not pass raw query params into filters.

## Security audit, 2026-12-07 (docs/VPS_SECURITY_CHECKLIST.md)

- **Never commit a list of vulnerabilities** (founder rule, 2026-12-07). Audit reports, pen-test output and open-finding lists stay on the founder's machine: `docs/SECURITY_AUDIT_*.md` is git-ignored. Commit the fixes and neutral operating docs only, and keep commit messages to what changed, not what is still exploitable.

- **Client address**: `lib/rate-limit/ip-headers.ts` is the ONE place that decides which header is trusted (x-real-ip, then the RIGHT-most x-forwarded-for; `SEBENZA_CLIENT_IP_HEADER` overrides). Better Auth reads the same list. Never read `x-forwarded-for` directly.
- **Raw Better Auth HTTP endpoints are disabled** (`disabledPaths` in `lib/auth/server.ts`): sign-up, sign-in, reset, verification, update-user, change-*, two-factor/*. Everything goes through the Server Actions, which call `auth.api.*` in-process. A new auth flow needs a Server Action, not a client `fetch` to `/api/auth/...`.
- **Security events**: `recordSecurityEvent` / `recordRequestSecurityEvent` (`lib/security/events.ts`, table `security_events`, migration 0085) feed `/admin/security`. Add a kind to `SECURITY_EVENT_KINDS` and to `EVENT_GROUPS` in `lib/security/query.ts`. Never store a raw email there; use `subjectHashFor`.
- **A failed second-factor check is sorted, not guessed** (2026-12-18, `lib/auth/two-factor-errors.ts`): wrong code, expired step, locked account, or a fault on OUR side. A server fault is recorded as `auth.2fa.error` with its reason on `/admin/security` (and in the daily digest), does not spend the guessing budget, and the sign-in screen only says the problem is on our side. Never put the reason in the message the person sees. `BETTER_AUTH_SECRET` also encrypts every authenticator secret and backup code: changing it makes every two-factor sign-in fail this way. Rotate with `BETTER_AUTH_SECRETS=1:<new>` while `BETTER_AUTH_SECRET` keeps the old value.
- **Second-factor lockout**: 6 open challenges in 15 minutes locks the password step for that account (hooks in `lib/auth/server.ts`). The two-factor plugin replaces the sign-in response after user hooks run, so detect a challenge by `twoFactorEnabled` on the user, not by the response body.
- **Rate limiter**: `lib/rate-limit/postgres.ts` (table `rate_limit_hits`, migration 0086) in production, memory in dev and vitest (`rateLimitStoreName()`, env `SEBENZA_RATE_LIMIT_STORE`). It fails open to memory on a database error. Call sites still use only `enforce` / `peek`.
- Scanner paths (`lib/security/probe-paths.ts`) are rewritten by `proxy.ts` to a bare 404 and logged. `db:seed` refuses non-local hosts.
- **Badge wording (Verification-Honesty)**: a PROFILE that passed the browser selfie reads "Selfie checked" (`<VerificationBadge subject="profile">`), never "Verified". Employment confirmed by an emailed contact reads "Confirmed by a named contact", never "Employer-verified". Organisations and qualifications checked by an admin keep "Verified".
- **A GET never records anything.** The employment verification page only reads (`previewVerificationByToken`); the answer is a form POST to `submitVerificationResponse`. Mail scanners open links, so any emailed link that changes state must land on a page with a button.
- **Viewer is read-only**: every org-member action that changes something, reveals a contact or downloads a document calls `memberCanEdit` (`lib/employer/org-role.ts`). Pools also need a verified organisation.
- **Admin-typed endpoints** (LLM URL, S3 endpoint, SMTP host) go through `lib/security/outbound.ts` at save AND at use. Private and loopback destinations need the operator env `SEBENZA_ALLOW_PRIVATE_OUTBOUND=1`.
- **Account erasure re-asks the password** (`auth.api.verifyPassword`, server-scoped).
- **CSP uses a per-request nonce in production** (`proxy.ts`): no `'unsafe-inline'` for scripts. Never add an inline `<script>` or an inline event handler; a `next/script` needs `nonce` (read `x-nonce` from `headers()`). JSON-LD blocks are data and are fine. Styles still allow inline. Every page must stay request-rendered: a statically prerendered page would lose its bootstrap scripts.
- **zod is v4**: `{ error: "..." }`, not `errorMap`. drizzle-zod was removed (unused).
- **Security digest**: `/api/cron/security-digest` emails admins only when `summariseDigest` says `worthSending` (`lib/security/digest.ts`). 26 scheduled jobs now.
- **Viewer UI**: pass `canEdit` (from `getMyOrgRole` + `canEditVacancies`) to employer components so read-only members do not see controls the server would refuse.
- Dates with a time: `formatDateTimeZA`; month and year: `formatMonthZA` (lib/utils). Same hydration rule as `formatDateZA`.

## Unconfirmed email follow-ups + public page alignment (2026-12-08)

- **One automatic reminder**: `/api/cron/verify-email-reminder` (08:00 UTC, migration 0087) emails a FRESH confirmation link once, to accounts one to seven days old that never confirmed. Marker `app_user.verification_reminded_at`, set before the send and cleared if the transport refuses. Older accounts are an admin decision.
- **Admin route**: `/admin/users?status=unconfirmed` lists them; "Send confirmation link" calls `adminSendVerificationLink` (10 minute cooldown, marker `verification_admin_sent_at`). Accounts older than seven days get the "your profile is waiting" wording (`reminderVariantFor`).
- **Fresh links come only from `sendVerificationReminder`** (`lib/auth/verification-reminder.ts`). It runs `auth.api.sendVerificationEmail` inside `verificationMailContext` so the one callback in `lib/auth/server.ts` swaps the wording and reports whether the transport accepted the mail. Never build a verification token by hand, and never export that helper from a `"use server"` file.
- **Mistyped domains** (`lib/auth/email-typo.ts`, explicit list, no fuzzy matching: ymail.com and mail.com are real): the sign-up forms offer a one-tap fix (`EmailTypoHint`, never blocks), the job skips them, and the admin action refuses and names the fix. A look-alike domain belongs to somebody else, so a link sent there hands a stranger the account. `adminEditUser` clears both markers when the address changes.
- **"Finish your profile" waits for a confirmed address** (`profile-completeness-nudge` requires `email_verified`). Never send an instruction the person cannot sign in to follow.
- Account email is still English only (no stored locale per user).
- **Public page columns**: every public section starts on the header's left edge: `mx-auto max-w-[1320px] px-5 md:px-10`. For a reading-width section add `grid grid-cols-[minmax(0,880px)]` to that same element (inline-flex children then need `justify-self-start`). Do not centre a narrower `max-w` column under the 1320px header. Legal and contact pages keep their centred document column.
- **Header breakpoint**: the desktop menu appears at `lg` (1024px), not `md`. At 768px it did not fit and the page scrolled sideways. `MobileNav` uses `lg:hidden` to match.
- **Local test server**: `. ./.env.test.local` FAILS in bash (BOM plus parentheses in a comment) and `next start` then silently reads `.env.local`, which is production. Parse the file line by line and refuse to start unless `DATABASE_URL` contains `localhost:54329/sebenza_test`. Playwright's own webServer is safe (it sets the env explicitly).

## Town outreach + profile follow-up (2026-12-09)

Built for the founder's in-person visits to local businesses. The finding behind it: 52 Rustenburg seekers, 6 with a profile fit to show, and no employer had ever searched.

- **"Ready" has ONE definition**: `lib/seeker/profile-gaps.ts` (pure). Photo, a summary of 20+ characters, three skills (taxonomy + custom) and a town. Used by the dashboard checklist, the follow-up and `/admin/outreach`. It is NOT the completeness score and must never feed ranking or search (equity: a photo must not decide who is found).
- **`/admin/outreach`** (`lib/admin/outreach.ts`): towns with people / ready / thin, a plain verdict, who still needs help, the town update, and the leaflet link. `loadProfileGapRows` (`db/queries/profile-gaps.ts`) is one pass over profiles in JS; push the town filter into SQL if the register outgrows a few thousand rows. It returns names of people who may not be searchable: admin and cron callers only.
- **One follow-up per profile, ever**: `profiles.profile_followup_sent_at` (migration 0088), shared by the daily job (`/api/cron/profile-followup`) and the admin town update (`sendTownProfileUpdate`), so nobody gets both. Send only through `sendProfileFollowup` (`lib/seeker/profile-followup.ts`).
- **A promise is being kept**: until 2026-12-09 the first nudge said "This is the only reminder we will send". The job follows up only on nudges sent after `NUDGE_PROMISE_ENDED_AT`. The town update can reach earlier people, but it is worded as news about their town, needs the admin to tick "this is true", and says so in its dialog. Do not widen the job to older nudges.
- **The town update states a fact** ("we are introducing Sebenza to businesses in <town>"). It must be true when sent. Never automate it.
- **Leaflet**: `/admin/outreach/leaflet?town=<slug>` lives in the `(adminprint)` route group so the admin sidebar does not print; the URL stays under `/admin` and the page calls `verifyAdmin()` itself. Counts come from `getTalentDirectory` (the same numbers as the public town page). Every line on it must describe something switched on today. QR target = `leafletTargetUrl` (`utm_source=visit`), which `channelOf` shows as "In-person visit (leaflet)".
- **Seeker dashboard**: `FirstReadChecklist` (server component, no client JS) sits at the top until photo, summary and three skills are in place. Strings: `seekerDash.overview.firstRead.*` in all four catalogs (zu/xh/af are drafts).
- No claim that a photo or a full profile "gets contacted more": there is no data for it yet. Say what employers read first, never what it earns.

## Recruiter tools (2026-12-13, docs/RECRUITER_TOOLS_PLAN.md)

Built from a recruiter's LinkedIn message read as a spec. Migrations 0089 and 0090, both applied in production.

- **Any one of**: `vacancies.skill_slugs` stays the full flat list; `vacancies.skill_any_of` (jsonb) holds groups of two or more of those slugs. A **requirement** is one ungrouped skill or one group (`lib/vacancy/skill-requirements.ts`, pure). Coverage, "top N", the invitation skills gap and Self Apply all count requirements, never slugs. The match still ranks and never excludes. Typing "or" between skills in the vacancy form makes a group; a comma separates skills; a slash never splits ("CI/CD").
- **Vacancy saves check the live skills and professions lists**, not the seed constants (an admin-approved skill used to be stripped and queued again). The lookup fails safe to an empty list.
- **Private client**: `client_confidential` + `client_description`. The seeker-facing read drops the client name on the server and returns the description. The name never leaves the workspace.
- **Shortlist links** (`feature_flag_shortlist_share`, default OFF in code, ON in production since 2026-12-14): tables `vacancy_shares` + `vacancy_share_candidates`, public page `/shortlist/<token>`. Accepted invitations on that vacancy only, 12 people per link, 10 live links per vacancy, 7 / 14 / 30 days. The page shows what `/p/<handle>` shows plus the role: no contact details, documents, salary or client name. Every read re-checks each person (changed their mind, blocked the org, left), the link, the vacancy, the org and the flag.
- **Opening a shortlist link records nothing.** The reader's "Interested" / "Not now" is a button press (`answerShortlist`, public and allow-listed in the server-action guard test, rate limited per link).
- **The person is always told**: a notification when the link is made, and a notice on their invitation page. Notification kinds are `vacancy.share.sent` and `vacancy.share.response`; a kind may not contain the word the DPIA R3 test forbids.
- Share-link notes refuse phone numbers and email addresses (contact goes through the reveal flow). Viewers can read the list of links; only Owners and Recruiters make or switch one off.
- **Still open**: the DPIA addendum for shortlist links (the flag went on before it), human review of the zu / xh / af strings, and a signed-in check on production.
- E2E: `tests/e2e/recruiter-tools.spec.ts` seeds its vacancy by SQL (`skill_slugs` is `text[]`, pass a JS array; `skill_any_of` goes through `sql.json`).
- Ads: `docs/social_media/videos/ads/` (ten voiced 9:16 ads and their builder). Recorded on the test database only; see its README.
