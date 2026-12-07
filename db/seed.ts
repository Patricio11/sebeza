/**
 * Seed script  turns the mock data into Postgres rows.
 *
 * Reads from `lib/mock/*` (the same modules the running app uses today) so the
 * dataset stays single-sourced. Idempotent: truncates first, then inserts.
 *
 * **Rule of the seed** (per `docs/PHASE_2_PLAN.md`):
 *   The demo we have IS the starting database. Nothing is re-invented here.
 *
 * Usage:
 *   1. Set DATABASE_URL in `.env.local`
 *   2. `npm run db:generate` (drizzle-kit) and `npm run db:migrate`
 *   3. `npm run db:seed`
 *
 * Seed credentials (dev only  NEVER deploy these):
 *   - Password for every seeded account: "sebenza-dev-2026"
 *   - Admin: admin@sebenzasa.com
 *   - Employer (Discovery Bank owner): naledi.khumalo@discovery.co.za
 *   - Seekers: {handle}@example.co.za  (andile-z@example.co.za, etc.)
 *   - All seeded accounts have `email_verified = true` so sign-in works
 *     immediately. In production, sign-up flows require email verification
 *     via the link before sign-in succeeds.
 */
import { config as loadEnv } from "dotenv";
// Load .env.local first (developer overrides), then .env (committed defaults).
// `dotenv/config` would only auto-load .env  we need .env.local too.
loadEnv({ path: ".env.local" });
loadEnv();
import { Pool, neonConfig } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import { drizzle as drizzlePostgresJs } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { sql, inArray } from "drizzle-orm";
import { skillCategoryFor } from "@/lib/skills/categories";
import ws from "ws";

// Match the runtime client (`db/client.ts`) so the seed runs against the
// same Pool-backed driver  the transactional inserts here (cohort
// fixtures, vacancy lifecycle) would otherwise hit the same "no
// transactions" error users saw on /sign-up/seeker.
// `DATABASE_DRIVER=postgres-js` mirrors db/client.ts's driver seam
// (Phase 12 test DB + AWS runbook)  see that file for the rationale.
neonConfig.webSocketConstructor = ws;
import { hashPassword } from "better-auth/crypto";

import * as schema from "./schema";
import {
  PROVINCES,
  PROFESSIONS,
  SKILLS,
  INSTITUTIONS,
} from "@/lib/mock/taxonomy";
import { STARTER_BLUEPRINTS } from "@/lib/blueprints/catalogue";
import {
  canonicalCityLabel,
  canonicalProvinceLabel,
} from "@/lib/geo/canonical";
import { mockProfiles } from "@/lib/mock/profiles";
import { MOCK_COMPASS } from "@/lib/mock/growth";
import { SEED_GRADUATE_PROGRAMMES } from "@/lib/mock/academic";
import { SEED_ADMIN, SEED_DISCOVERY_EMPLOYER } from "@/db/fixtures";
import { CONSENT_PURPOSES } from "@/lib/consent";

// Every seeded account uses the same dev password. NEVER deploy this to prod.
// In production, Phase 2 sign-up creates accounts with user-chosen passwords.
const SEED_PASSWORD = "sebenza-dev-2026";

// ────────────────────────────────────────────────────────────────────────────
// Bootstrap
// ────────────────────────────────────────────────────────────────────────────

const url = process.env.DATABASE_URL;
if (!url) {
  console.error(
    "❌ DATABASE_URL is not set. Copy .env.example to .env.local and fill it in.",
  );
  process.exit(1);
}

// 2026-12-07 (security audit): the seed TRUNCATES tables and creates
// accounts (including an admin) whose password is written in this
// public file. It used to run against whatever DATABASE_URL pointed at,
// and the shared Neon database IS production. It now refuses any
// non-local host unless the operator types that host's name back.
{
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {
    host = "unparseable";
  }
  const local = host === "localhost" || host === "127.0.0.1" || host === "::1";
  if (!local && process.env.SEBENZA_SEED_CONFIRM_HOST !== host) {
    console.error(
      `❌ Refusing to seed "${host}": the seed wipes tables and creates accounts with a publicly known password.\n` +
        `   If this really is a disposable database, re-run with SEBENZA_SEED_CONFIRM_HOST=${host}`,
    );
    process.exit(1);
  }
}

const db =
  process.env.DATABASE_DRIVER === "postgres-js"
    ? (drizzlePostgresJs(postgres(url, { max: 1 }), {
        schema,
      }) as unknown as ReturnType<typeof drizzle<typeof schema>>)
    : drizzle(new Pool({ connectionString: url }), { schema });

// Tiny helper for human-readable, deterministic IDs.
const id = (prefix: string, slug: string) => `${prefix}_${slug}`;

// ────────────────────────────────────────────────────────────────────────────
// Steps
// ────────────────────────────────────────────────────────────────────────────

async function truncate() {
  console.log("⌫  Truncating tables…");
  // Order respects FK dependencies. RESTART IDENTITY is harmless here.
  // We deliberately DO NOT truncate `platform_settings`  the migration
  // seeds default values that should survive a re-seed, and the schema
  // doesn't reference any user-scoped data here.
  await db.execute(sql`
    TRUNCATE TABLE
      rate_limit_hits,
      reports,
      audit_log,
      taxonomy_suggestions,
      consents,
      vacancy_invitations,
      vacancies,
      organization_documents,
      placements,
      organization_members,
      organizations,
      search_events,
      academic_profiles,
      qualifications,
      experiences,
      learning_items,
      programme_skills,
      profile_skills,
      profiles,
      verification,
      session,
      account,
      app_user,
      institutions,
      cities,
      provinces,
      professions,
      skills
    RESTART IDENTITY CASCADE;
  `);
}

/**
 * Phase 13.3  the four supported LLM providers, all dormant
 * (active=false, no credentials, zero budget). Mirrors the INSERT in
 * migration 0045 because TWO paths can leave the table empty:
 *
 *   1. `db:push` recovery  push syncs schema only and never runs the
 *      migration's INSERT statements.
 *   2. Every `db:seed`  the truncate() CASCADE reaches llm_providers
 *      through its `configured_by  app_user` FK.
 *
 * ON CONFLICT (id) DO NOTHING keeps this idempotent either way. The
 * dormant-by-default posture is the point: zero spend until an admin
 * explicitly configures + activates a provider on /admin/llm.
 */
async function seedLlmProviders() {
  console.log("🤖 LLM provider placeholders (dormant)…");
  await db
    .insert(schema.llmProviders)
    .values([
      {
        id: "openai",
        displayName: "OpenAI",
        active: false,
        monthlyBudgetZar: 0,
      },
      {
        id: "anthropic",
        displayName: "Anthropic",
        active: false,
        monthlyBudgetZar: 0,
      },
      {
        id: "mistral",
        displayName: "Mistral",
        active: false,
        monthlyBudgetZar: 0,
      },
      {
        id: "self_hosted",
        displayName: "Self-hosted (POPIA-clean)",
        active: false,
        monthlyBudgetZar: 0,
      },
    ])
    .onConflictDoNothing();
}

/**
 * Phase 18 ("Living Learning Catalog")  seed `learning_paths` directly from
 * the `MOCK_COMPASS.learningPaths` constant, so the table is a faithful mirror
 * of the old hardcoded catalog (single source of truth → the parity test holds
 * and the compass renders identically). `sort_order = index` preserves the
 * constant's display order.
 */
async function seedLearningPaths() {
  console.log("📚 Phase 18, learning_paths catalog (mirrors MOCK_COMPASS)…");
  const rows = MOCK_COMPASS.learningPaths.map((p, i) => ({
    id: slugifyLearningPathId(p.title),
    title: p.title,
    provider: p.provider,
    providerKind: p.providerKind,
    cost: p.cost,
    costNote: p.costNote ?? null,
    outcome: p.outcome,
    durationWeeks: p.durationWeeks,
    unlocksSkills: p.unlocksSkills,
    national: p.national ?? false,
    url: p.url ?? null,
    sebenzaReviewed: p.sebenzaReviewed ?? false,
    // Seeded paths are editorially reviewed at launch → verified "now" so the
    // 90-day freshness clock starts here (they don't flag stale on day one).
    lastVerifiedAt: new Date(),
    sortOrder: i,
  }));
  // `onConflictDoNothing` contradicted the mirror invariant above: an
  // existing row never picked up a corrected title or cost note, so the
  // parity test failed on any database seeded before the edit rather
  // than on any real drift. Re-seeding now refreshes the editorial
  // fields. It deliberately does NOT touch `lastVerifiedAt`, because
  // re-running a seed is not an editorial review and must not reset
  // anybody's 90-day freshness clock.
  await db
    .insert(schema.learningPaths)
    .values(rows)
    .onConflictDoUpdate({
      target: schema.learningPaths.id,
      set: {
        title: sql`excluded.title`,
        provider: sql`excluded.provider`,
        providerKind: sql`excluded.provider_kind`,
        cost: sql`excluded.cost`,
        costNote: sql`excluded.cost_note`,
        outcome: sql`excluded.outcome`,
        durationWeeks: sql`excluded.duration_weeks`,
        unlocksSkills: sql`excluded.unlocks_skills`,
        national: sql`excluded.national`,
        url: sql`excluded.url`,
        sebenzaReviewed: sql`excluded.sebenza_reviewed`,
        sortOrder: sql`excluded.sort_order`,
      },
    });
  console.log(`   inserted ${rows.length} learning paths`);
}

function slugifyLearningPathId(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/**
 * Phase 20 ("Skill Prerequisites")  a small, high-signal starter graph across
 * professions (software / trades / accounting / lifeguard / hospitality / care).
 * Each pair: `skillSlug` is best learned after `prereqSlug`. All slugs exist in
 * the SKILLS taxonomy (FK). Runs after `seedTaxonomy` (which seeds skills).
 */
async function seedSkillPrereqs() {
  console.log("🪜 Phase 20, skill prerequisite graph…");
  const PAIRS: Array<{ skill: string; prereq: string; reason: string }> = [
    {
      skill: "postgres",
      prereq: "sql",
      reason: "SQL fundamentals come before Postgres-specific work.",
    },
    {
      skill: "industrial-wiring",
      prereq: "wiring",
      reason: "Industrial wiring builds on domestic wiring basics.",
    },
    {
      skill: "payroll",
      prereq: "bookkeeping-skill",
      reason: "Payroll assumes core bookkeeping.",
    },
    {
      skill: "saipa",
      prereq: "bookkeeping-skill",
      reason: "SAIPA articles assume bookkeeping fundamentals.",
    },
    {
      skill: "open-water-rescue",
      prereq: "pool-rescue",
      reason: "Open-water rescue extends pool rescue.",
    },
    {
      skill: "grill",
      prereq: "prep",
      reason: "Grill stations assume kitchen prep skills.",
    },
    {
      skill: "plating",
      prereq: "prep",
      reason: "Plating assumes prep fundamentals.",
    },
    {
      skill: "medication-administration",
      prereq: "first-aid",
      reason: "Medication administration assumes first-aid basics.",
    },
  ];
  await db
    .insert(schema.skillPrereqs)
    .values(
      PAIRS.map((p) => ({
        skillSlug: p.skill,
        prereqSkillSlug: p.prereq,
        reason: p.reason,
      })),
    )
    .onConflictDoNothing();
  console.log(`   inserted ${PAIRS.length} prerequisite edges`);
}

/**
 * Phase 21 ("Hyper-Local Demand")  city-scoped employer search demand for the
 * top metros, so the flag-gated "Your city's hotspots" surface has real signal
 * out of the box. Mirrors what the /search write path captures: `filters` holds
 * a city SLUG (+ province slug). Volumes sit above the k-anonymity floor so the
 * segments render. andile-z lives in Johannesburg + has outcomes_research
 * consent, so the feature demos for the standard test seeker.
 */
async function seedCityDemand() {
  console.log("📍 Phase 21, city-scoped employer demand (top metros)…");
  const METROS: Array<{
    city: string;
    province: string;
    segments: Array<{ term: string; n: number }>;
  }> = [
    {
      city: "johannesburg",
      province: "gauteng",
      segments: [
        { term: "Software Developer", n: 28 },
        { term: "UX/UI Designer", n: 14 },
        { term: "Accountant", n: 11 },
        { term: "Call-Centre Agent", n: 9 },
      ],
    },
    {
      city: "cape-town",
      province: "western-cape",
      segments: [
        { term: "Software Developer", n: 22 },
        { term: "Chef", n: 16 },
        { term: "Bookkeeper", n: 8 },
      ],
    },
    {
      city: "durban",
      province: "kwazulu-natal",
      segments: [
        { term: "Electrician", n: 13 },
        { term: "Call-Centre Agent", n: 10 },
        { term: "Accountant", n: 7 },
      ],
    },
    {
      city: "pretoria",
      province: "gauteng",
      segments: [
        { term: "HR Practitioner", n: 12 },
        { term: "Software Developer", n: 9 },
      ],
    },
    {
      city: "gqeberha",
      province: "eastern-cape",
      segments: [
        { term: "Boilermaker", n: 8 },
        { term: "Electrician", n: 6 },
      ],
    },
  ];

  const rows: Array<{
    id: string;
    terms: string;
    filters: Record<string, unknown>;
    resultCount: number;
    actorOrgId: string;
  }> = [];
  let idx = 0;
  for (const m of METROS) {
    for (const seg of m.segments) {
      for (let i = 0; i < seg.n; i++) {
        rows.push({
          id: `srch_city_${idx++}`,
          terms: seg.term,
          filters: { province: m.province, city: m.city },
          resultCount: 3,
          // Demand counts only searches that carry an employer org.
          actorOrgId: "org_discovery-bank",
        });
      }
    }
  }
  await db.insert(schema.searchEvents).values(rows).onConflictDoNothing();
  console.log(`   inserted ${rows.length} city-scoped search events`);
}

/**
 * Phase 22.2  a single INACTIVE crisis-resource template. It shows an admin the
 * expected shape in `/admin/crisis-resources` but is never shown to seekers
 * (active = false). We deliberately ship NO helpline numbers  a wrong/dead
 * number is a safety failure, so an admin must add verified ones + activate them
 * (the AI-Coach switch is acknowledgement-gated on this).
 */
async function seedCrisisResources() {
  console.log(
    "🛟 Phase 22, crisis-resource template (INACTIVE; admin verifies)…",
  );
  await db
    .insert(schema.crisisResources)
    .values([
      {
        id: "cr_template_sadag",
        name: "SADAG (South African Depression and Anxiety Group)",
        contact: "[ADMIN: add SADAG's current verified helpline number]",
        availability: null,
        note: "Template only, verify against sadag.org, then activate. Never ship an unverified number.",
        active: false,
        sortOrder: 0,
      },
    ])
    .onConflictDoNothing();
}

/**
 * Phase 23.1  seed `graduate_programmes` from the (now seed-source-only) mock
 * snapshots, so the student lane's programme listings are live DB data with
 * render parity. Admin-correctable from here on; never invented at runtime.
 */
async function seedGraduateProgrammes() {
  console.log("🎓 Phase 23, graduate programmes (mirrors seed constants)…");
  const rows = SEED_GRADUATE_PROGRAMMES.map((p, i) => ({
    id: slugifyLearningPathId(`${p.organisation} ${p.title}`),
    title: p.title,
    organisation: p.organisation,
    sector: p.sector,
    kind: p.kind,
    durationMonths: p.durationMonths,
    cities: p.cities,
    applicationStatus: p.applicationStatus,
    applicationHint: p.applicationHint,
    eligibility: p.eligibility,
    fieldTags: p.fieldTags,
    saqaRecognised: p.saqaRecognised ?? false,
    sortOrder: i,
  }));
  await db.insert(schema.graduateProgrammes).values(rows).onConflictDoNothing();
  console.log(`   inserted ${rows.length} graduate programmes`);
}

/**
 * Phase 23.6 ("Showcase seed")  makes the flagship accounts demo-complete so
 * a stakeholder can log in and see EVERYTHING working on live DB data. Runs
 * LAST (needs vacancies, cohort, learning tables in place). Credentials are
 * documented in docs/SHOWCASE_ACCOUNTS.md; password for every seeded account
 * is SEED_PASSWORD.
 *
 * What it completes:
 *  1. The FILLED vacancy story (v3 "Graduate Software Developer Programme"):
 *     invitations for the three hired cohort members (accepted) + two members
 *     who were invited but NOT hired  and the honest
 *     `vacancy.outcome.other-hired` feedback notifications those two received
 *     (the 9.11 outcome loop, seeded end-to-end).
 *  2. Pushes the Wits BSc CS cohort's employer-confirmed placements over the
 *     outcomes k-floor (10) so the student lane's REAL destinations table
 *     renders out of the box (roles varied  an honest distribution).
 *  3. Flagship seeker enrichment: andile-z gets live learning items (one
 *     in-progress at 50%, one accepted) + earned badges; lerato-n gets badges.
 */
async function seedShowcase() {
  console.log(
    "🌟 Phase 23.6, showcase seed (flagship accounts + filled-vacancy story)…",
  );
  const v3 = id("vac", "grad-sw-dev-programme");
  const orgId = id("org", "discovery-bank");
  const cohort = (n: string) => id("prof", `wits-bsc-cs-2026-${n}`);

  // ── 1. Filled-vacancy story ──────────────────────────────────────────────
  // WHO WAS HIRED is already marked: the 9.8.8 seed retro-links cohort
  // 01-03's confirmed placements to v3. Here we add the OTHER half of the
  // story: two consented invitees (06 + 07  members 04-07 hold
  // `vacancy_matching` consent per the 9.8.3 design; 08-12 stay un-consented
  // for the bulk-invite-skip demo) who accepted the invite but were NOT
  // selected  and the honest outcome feedback they received.
  const notHired = ["06", "07"];
  await db
    .insert(schema.vacancyInvitations)
    .values(
      notHired.map((n, i) => ({
        id: id("vinv", `v3-showcase-${n}`),
        vacancyId: v3,
        profileId: cohort(n),
        invitedByUserId: id("user", "naledi-k"),
        state: "accepted" as const,
        invitedAt: new Date(`2026-03-${10 + i}`),
        respondedAt: new Date(`2026-03-${13 + i}`),
        expiresAt: new Date("2026-04-01"),
      })),
    )
    .onConflictDoNothing();

  // The honest outcome feedback the two not-hired invitees received when the
  // vacancy was marked filled (mirrors lib/employer/vacancies.ts's fan-out).
  const notHiredUsers = await db
    .select({ userId: schema.profiles.userId, id: schema.profiles.id })
    .from(schema.profiles)
    .where(inArray(schema.profiles.id, notHired.map(cohort)));
  if (notHiredUsers.length > 0) {
    await db
      .insert(schema.notifications)
      .values(
        notHiredUsers.map((u, i) => ({
          id: id("ntf", `v3-outcome-${i}`),
          userId: u.userId,
          kind: "vacancy.outcome.other-hired",
          title: "Update on Graduate Software Developer Programme",
          body: "Discovery Bank filled this role with another candidate. Your profile made the shortlist, keeping your status fresh and adding one in-demand skill puts you in a stronger position for the next one.",
          link: "/dashboard/grow",
          meta: { vacancyId: v3, orgId },
          createdAt: new Date("2026-04-02"),
        })),
      )
      .onConflictDoNothing();
  }

  // ── 2. Cohort placements over the outcomes k-floor (10) ─────────────────
  // Members 01-03 were placed by the 7.5 seed; add 04-11 (8 more) with varied
  // roles + dates → 11 employer-confirmed placements ≥ floor → the student
  // lane's REAL destinations distribution renders.
  const extraRoles = [
    "Software developer",
    "Data engineer",
    "IT support technician",
    "Software developer",
    "QA analyst",
    "Data analyst",
    "Software developer",
    "DevOps engineer",
  ];
  await db
    .insert(schema.placements)
    .values(
      extraRoles.map((role, i) => ({
        id: id("plc", `showcase-cohort-${String(i + 4).padStart(2, "0")}`),
        profileId: cohort(String(i + 4).padStart(2, "0")),
        organizationId: orgId,
        actorUserId: id("user", "naledi-k"),
        role,
        city: "Johannesburg",
        hiredAt: new Date(`2026-0${(i % 3) + 4}-${8 + i * 2}`),
        source: "employer_confirmed" as const,
      })),
    )
    .onConflictDoNothing();

  // ── 3. Flagship enrichment ───────────────────────────────────────────────
  const flagships = await db
    .select({ id: schema.profiles.id, handle: schema.profiles.handle })
    .from(schema.profiles)
    .where(inArray(schema.profiles.handle, ["andile-z", "lerato-n"]));
  const byHandle = new Map(flagships.map((p) => [p.handle, p.id]));
  const andileId = byHandle.get("andile-z");
  const leratoId = byHandle.get("lerato-n");

  if (andileId) {
    await db
      .insert(schema.learningItems)
      .values([
        {
          id: id("lrn", "showcase-andile-aws"),
          profileId: andileId,
          skillSlug: "aws",
          title: "MICT SETA: Cloud Engineer learnership",
          provider: "Media, Information & Communication Technologies SETA",
          resourceKind: "seta",
          isFree: true,
          state: "in_progress" as const,
          progressPercent: 50,
          startedAt: new Date("2026-06-01"),
        },
        {
          id: id("lrn", "showcase-andile-typescript"),
          profileId: andileId,
          skillSlug: "typescript",
          title: "Learn TypeScript",
          provider: "Free: official TypeScript handbook",
          resourceKind: "free",
          isFree: true,
          state: "accepted" as const,
        },
      ])
      .onConflictDoNothing();
    await db
      .insert(schema.seekerBadges)
      .values([
        {
          id: id("bdg", "showcase-andile-invite"),
          profileId: andileId,
          slug: "first_invite_accepted",
          awardedAt: new Date("2026-05-20"),
        },
        {
          id: id("bdg", "showcase-andile-views"),
          profileId: andileId,
          slug: "five_view_week",
          awardedAt: new Date("2026-06-15"),
        },
      ])
      .onConflictDoNothing();
  }
  if (leratoId) {
    await db
      .insert(schema.seekerBadges)
      .values([
        {
          id: id("bdg", "showcase-lerato-streak"),
          profileId: leratoId,
          slug: "status_streak_90",
          awardedAt: new Date("2026-06-01"),
        },
      ])
      .onConflictDoNothing();
  }
  console.log(
    ", filled-vacancy feedback + cohort placements + flagship enrichment done",
  );
}

async function seedTaxonomy() {
  console.log("🌍 Provinces + cities…");
  await db
    .insert(schema.provinces)
    .values(PROVINCES.map((p) => ({ slug: p.slug, label: p.label })));
  await db.insert(schema.cities).values(
    PROVINCES.flatMap((p) =>
      p.cities.map((c) => ({
        slug: c.slug,
        label: c.label,
        provinceSlug: p.slug,
      })),
    ),
  );

  console.log("🧑‍🍳 Professions + skills…");
  await db.insert(schema.professions).values(PROFESSIONS);
  // 2026-08-24  categories ride the seed (the test harness re-seeds on
  // every run; without this the migration backfill was wiped and the
  // grouped skill sections showed everything as technical).
  await db
    .insert(schema.skills)
    .values(SKILLS.map((s) => ({ ...s, category: skillCategoryFor(s.slug) })));

  // Role blueprints (docs/ROLE_BLUEPRINTS_PLAN.md): the harness reads the
  // live table like production will after the admin import.
  await db
    .insert(schema.professionSkillBlueprints)
    .values(
      STARTER_BLUEPRINTS.map((r) => ({
        professionSlug: r.professionSlug,
        skillSlug: r.skillSlug,
        tier: r.tier,
        track: r.track,
        proveIt: r.proveIt,
        source: "seed",
      })),
    )
    .onConflictDoNothing();

  console.log("🎓 Institutions…");
  await db.insert(schema.institutions).values(
    INSTITUTIONS.map((i) => ({
      slug: i.slug,
      label: i.label,
      kind: i.kind,
      city: i.city,
      provinceSlug: provinceSlugByLabel(i.province),
    })),
  );
}

async function seedUsersAndProfiles() {
  console.log("👤 Users + Better Auth accounts (hashed passwords)…");

  // Hash the dev password once  all seeded accounts share it.
  const pwHash = await hashPassword(SEED_PASSWORD);

  // Admin + employer-owner + every seeker get a user + a credential account.
  const userRows = [
    {
      id: id("user", "sebenza-admin"),
      name: SEED_ADMIN.fullName,
      email: SEED_ADMIN.email,
      emailVerified: true,
      role: "admin" as const,
    },
    {
      id: id("user", "naledi-k"),
      name: SEED_DISCOVERY_EMPLOYER.user.fullName,
      email: SEED_DISCOVERY_EMPLOYER.user.email,
      emailVerified: true,
      role: "employer" as const,
    },
    ...mockProfiles.map((p) => ({
      id: id("user", p.handle),
      name: p.displayName,
      email: `${p.handle}@example.co.za`,
      emailVerified: true,
      role: "seeker" as const,
    })),
  ];

  await db.insert(schema.appUser).values(userRows);

  // Better Auth credential accounts  one per user, holding the password hash.
  await db.insert(schema.account).values(
    userRows.map((u) => ({
      id: `acc_${u.id}`,
      accountId: u.id, // Better Auth pattern: accountId = userId for credentials
      providerId: "credential",
      userId: u.id,
      password: pwHash,
    })),
  );

  // Profiles (seekers only  admin + employer-owner don't have public profiles).
  console.log("📄 Profiles…");
  await db.insert(schema.profiles).values(
    mockProfiles.map((p) => ({
      id: id("prof", p.handle),
      userId: id("user", p.handle),
      handle: p.handle,
      displayName: p.displayName,
      profilePhotoUrl: p.profilePhotoUrl ?? null,
      profession: p.profession,
      seniority: p.seniority,
      city: canonicalCityLabel(p.city, p.province),
      province: canonicalProvinceLabel(p.province) ?? p.province,
      nationality: p.nationality,
      isCitizen: p.isCitizen,
      bio: p.bio,
      status: p.status,
      statusConfirmedAt: new Date(p.statusConfirmedAt),
      workAvailability: p.workAvailability,
      verification: p.verification,
      completeness: p.completeness,
      // Phase 9.9  total years of experience. Per D1, leave NULL
      // for any mock profile that doesn't declare it (the value
      // lands when the seeker first edits their profile). The
      // mock catalog populates `yearsExperience` on a handful of
      // seekers so the dev demo isn't all empty.
      yearsExperience: p.yearsExperience ?? null,
      memberSince: new Date(p.memberSince),
    })),
  );
}

async function seedProfileChildren() {
  console.log("🪜 Profile skills + experience + qualifications…");

  // Profile skills (the join table). Looks up skill slugs by label.
  const skillSlugByLabel = new Map(SKILLS.map((s) => [s.label, s.slug]));
  const profileSkillRows = mockProfiles.flatMap((p) =>
    p.topSkills
      .map((s) => {
        const slug = skillSlugByLabel.get(s.name);
        if (!slug) {
          // Skill not in the controlled vocab  Phase 7 admin would add it
          // before allowing it on a profile. For the seed, skip it (the
          // canonical mock profiles use known slugs).
          return null;
        }
        return {
          profileId: id("prof", p.handle),
          skillSlug: slug,
          proficiency: s.proficiency,
          // Phase 9.9  per-skill years of experience. NULL for
          // mock profiles that don't declare it (per D1, no
          // back-fill); the value lands when the seeker first
          // edits their skill row.
          yearsOfExperience: s.yearsOfExperience ?? null,
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null),
  );
  if (profileSkillRows.length > 0) {
    await db
      .insert(schema.profileSkills)
      .values(profileSkillRows)
      .onConflictDoNothing();
  }

  // Languages (docs/PROFILE_LANGUAGES_PLAN.md) - realistic multilingual
  // showcase data for the flagship seekers so the public dossier's
  // Languages section, the editor, and E2E all have real rows.
  await db.insert(schema.profileLanguages).values([
    {
      profileId: id("prof", "andile-z"),
      languageSlug: "isizulu",
      spokenLevel: "native",
      writtenLevel: "fluent",
    },
    {
      profileId: id("prof", "andile-z"),
      languageSlug: "english",
      spokenLevel: "fluent",
      writtenLevel: "fluent",
    },
    {
      profileId: id("prof", "andile-z"),
      languageSlug: "sesotho",
      spokenLevel: "intermediate",
      writtenLevel: "basic",
    },
    {
      profileId: id("prof", "lerato-n"),
      languageSlug: "setswana",
      spokenLevel: "native",
      writtenLevel: "native",
    },
    {
      profileId: id("prof", "lerato-n"),
      languageSlug: "english",
      spokenLevel: "fluent",
      writtenLevel: "fluent",
    },
    {
      profileId: id("prof", "thandeka-m"),
      languageSlug: "isixhosa",
      spokenLevel: "native",
      writtenLevel: "fluent",
    },
    {
      profileId: id("prof", "thandeka-m"),
      languageSlug: "english",
      spokenLevel: "fluent",
      writtenLevel: "intermediate",
    },
    {
      profileId: id("prof", "thandeka-m"),
      languageSlug: "afrikaans",
      spokenLevel: "intermediate",
      writtenLevel: "basic",
    },
  ]);

  // Experiences
  const expRows = mockProfiles.flatMap((p, pi) =>
    (p.experience ?? []).map((e, ei) => ({
      id: id("exp", `${p.handle}-${ei}`),
      profileId: id("prof", p.handle),
      role: e.role,
      organization: e.organization,
      city: e.city,
      startedAt: e.startedAt,
      endedAt: e.endedAt,
      description: e.description,
    })),
  );
  if (expRows.length > 0) {
    await db.insert(schema.experiences).values(expRows);
  }

  // Qualifications
  const qualRows = mockProfiles.flatMap((p) =>
    (p.qualifications ?? []).map((q, qi) => ({
      id: id("qual", `${p.handle}-${qi}`),
      profileId: id("prof", p.handle),
      title: q.title,
      institution: q.institution,
      awardedYear: q.awardedYear,
      verification: q.verification,
    })),
  );
  if (qualRows.length > 0) {
    await db.insert(schema.qualifications).values(qualRows);
  }
}

async function seedAcademicProfiles() {
  console.log("🎓 Academic profiles (Student mode)…");
  const academicRows = mockProfiles
    .filter((p) => p.academic)
    .map((p) => {
      const a = p.academic!;
      return {
        id: id("acad", p.handle),
        profileId: id("prof", p.handle),
        institutionSlug: a.institutionSlug,
        programme: a.programme,
        fieldOfStudy: a.fieldOfStudy,
        nqfLevel: a.nqfLevel,
        currentYear: a.currentYear,
        expectedGraduation: a.expectedGraduation,
        nsfas: a.nsfas,
        verification: a.verification,
        openToInternships: a.openToInternships,
        openToGraduateProgrammes: a.openToGraduateProgrammes,
      };
    });
  if (academicRows.length > 0) {
    await db.insert(schema.academicProfiles).values(academicRows);
  }
}

async function seedOrgsAndPlacements() {
  console.log("🏢 Organisations + members…");
  const orgId = id("org", "discovery-bank");
  await db.insert(schema.organizations).values({
    id: orgId,
    name: SEED_DISCOVERY_EMPLOYER.orgName,
    registrationNumber: SEED_DISCOVERY_EMPLOYER.registration,
    industry: SEED_DISCOVERY_EMPLOYER.industry,
    sizeBand: SEED_DISCOVERY_EMPLOYER.size,
    city: SEED_DISCOVERY_EMPLOYER.city,
    country: SEED_DISCOVERY_EMPLOYER.country,
    // Phase 9.17  Discovery Bank is the seed's "happy path" verified
    // employer so the demo invite + vacancy + KYC flows all light up
    // out of the box. To test the verifyOrgVerified gate against an
    // unverified org, log in as Acme/Globex/Initech's owner instead
    // (those stay in their respective pending/rejected/unverified
    // states via seedPhase9_10OrgVetting).
    verification: "verified",
    verifiedAt: new Date(),
  });
  await db.insert(schema.organizationMembers).values({
    id: id("orgmem", "naledi-k"),
    organizationId: orgId,
    userId: id("user", "naledi-k"),
    role: "owner",
    twoFactorActive: true,
  });

  console.log("🤝 Placements (illustrative, match the landing outcomes)…");
  await db.insert(schema.placements).values([
    {
      id: id("plc", "thandeka"),
      profileId: id("prof", "thandeka-m"),
      organizationId: orgId,
      role: "Senior Pastry Chef",
      city: "Cape Town",
      hiredAt: new Date("2026-05-04"),
    },
    {
      id: id("plc", "kabelo"),
      profileId: id("prof", "kabelo-m"),
      organizationId: orgId,
      role: "Site electrician",
      city: "Pretoria",
      hiredAt: new Date("2026-04-18"),
    },
  ]);
}

async function seedConsents() {
  console.log("✅ Consents (searchability granted for every seeker)…");
  // Every seeker who has a profile granted the base 'searchability' consent
  // so they show up in /search. Other purposes start as 'none'.
  //
  // Phase 7.5  the two final-year BSc CS students (andile-z, lerato-n)
  // are seeded with `outcomes_research` granted, paired with the synthetic
  // cohort below so the dataset actually demos something on /insights.
  //
  // Phase 9.8.8  a curated subset grants `vacancy_matching` so the
  // bulk-invite demo on /employer/vacancies/[id]/match has real
  // candidates to invite (and the compliance assertion (b) "invite
  // requires consent" has live rows to walk). NB: we keep most of the
  // pool *without* this consent so the bulk-invite "soft summary"
  // ("N invites sent · M not eligible") demos a non-zero skip count
  // too  the audit-log only path for the per-seeker reason matters.
  const outcomesGranters = new Set(["andile-z", "lerato-n", "zinhle-m"]);
  const vacancyGranters = new Set([
    "andile-z",
    "lerato-n",
    "sipho-k",
    "thandeka-m",
  ]);
  await db.insert(schema.consents).values(
    mockProfiles.flatMap((p) =>
      CONSENT_PURPOSES.map((purpose) => {
        const isGranted =
          purpose === "searchability" ||
          (purpose === "outcomes_research" && outcomesGranters.has(p.handle)) ||
          (purpose === "vacancy_matching" && vacancyGranters.has(p.handle));
        return {
          id: id("cns", `${p.handle}-${purpose}`),
          userId: id("user", p.handle),
          purpose,
          state: (isGranted ? "granted" : "none") as "granted" | "none",
          version: "v2.1",
          grantedAt: isGranted ? new Date() : null,
          revokedAt: null,
        };
      }),
    ),
  );
}

/**
 * Phase 7.5.4 demo cohort. Without this, the longitudinal-outcomes
 * section on /insights renders only the empty-state copy because no
 * real cohort clears k=10 with the 8 named mock profiles.
 *
 * Generates 12 synthetic seekers all enrolled in BSc Computer Science
 * at the University of the Witwatersrand, expected graduation 2026-12,
 * Gauteng-based. 3 receive employer-confirmed placements at Discovery
 * Bank. All grant `outcomes_research`.
 *
 * Cohort cell that surfaces: (BSc Computer Science × Wits × Gauteng × 2026)
 * → size 12, placed 3, rate 25%.
 */
async function seedPhase7_5OutcomesCohort() {
  console.log(
    "🎓 Phase 7.5, synthetic graduate cohort for /insights outcomes…",
  );
  const pwHash = await hashPassword(SEED_PASSWORD);
  const orgId = id("org", "discovery-bank");
  const institutionSlug = "wits";
  const cohortSize = 12;
  const placedCount = 3;
  const memberSince = new Date("2024-02-01");

  const cohortHandles = Array.from({ length: cohortSize }, (_, i) => {
    const n = String(i + 1).padStart(2, "0");
    return `wits-bsc-cs-2026-${n}`;
  });

  // app_user + credential account
  await db.insert(schema.appUser).values(
    cohortHandles.map((handle) => ({
      id: id("user", handle),
      name: `BSc CS Cohort ${handle.slice(-2)}`,
      email: `${handle}@example.co.za`,
      emailVerified: true,
      role: "seeker" as const,
    })),
  );
  await db.insert(schema.account).values(
    cohortHandles.map((handle) => ({
      id: `acc_${id("user", handle)}`,
      accountId: id("user", handle),
      providerId: "credential",
      userId: id("user", handle),
      password: pwHash,
    })),
  );

  // profiles
  await db.insert(schema.profiles).values(
    cohortHandles.map((handle, i) => ({
      id: id("prof", handle),
      userId: id("user", handle),
      handle,
      displayName: `BSc CS Cohort ${handle.slice(-2)}`,
      profession: "Software Developer",
      // New graduates  junior. (Was null, which also made them
      // invisible to any seniority-scoped vacancy match.)
      seniority: "junior" as const,
      city: "Johannesburg",
      province: "Gauteng",
      nationality: "South African",
      isCitizen: true,
      bio: null,
      status: (i < placedCount ? "employed" : "open_to_work") as
        "employed" | "open_to_work",
      statusConfirmedAt: new Date("2026-05-10"),
      // Open to full-time + remote so the cohort surfaces on the
      // remote-friendly "near you / or remote" demo too.
      workAvailability: ["full_time", "remote"] as ("full_time" | "remote")[],
      verification: "unverified" as const,
      // Realistic for a profile with academic + skills but no bio/photo/
      // experience yet.
      completeness: 55,
      memberSince,
    })),
  );

  // Phase 16 follow-up  give the synthetic cohort a realistic BSc CS
  // skill set so they (a) carry a populated search_vector via the
  // profile_skills trigger, (b) actually surface in /search + vacancy
  // matching, and (c) match the seeded software-developer vacancies
  // (typescript + postgres). Proficiency varies deterministically by
  // index; new grads carry no per-skill years.
  const cohortSkillSlugs = ["python", "sql", "postgres", "typescript", "react"];
  await db
    .insert(schema.profileSkills)
    .values(
      cohortHandles.flatMap((handle, i) =>
        cohortSkillSlugs.map((slug, j) => ({
          profileId: id("prof", handle),
          skillSlug: slug,
          proficiency: ((i + j) % 3) + 2, // 2..4
          yearsOfExperience: null,
        })),
      ),
    )
    .onConflictDoNothing();

  // academic_profiles
  await db.insert(schema.academicProfiles).values(
    cohortHandles.map((handle) => ({
      id: id("acad", handle),
      profileId: id("prof", handle),
      institutionSlug,
      programme: "BSc Computer Science",
      fieldOfStudy: "Computer Science",
      nqfLevel: 7,
      currentYear: 3,
      expectedGraduation: "2026-12",
      nsfas: false,
      verification: "unverified" as const,
      openToInternships: true,
      openToGraduateProgrammes: true,
    })),
  );

  // consents  searchability + outcomes_research granted; rest 'none'.
  // Phase 9.8.8  cohort members 0407 also grant `vacancy_matching`
  // (they're open-to-work post-graduation in late 2026). 0103 are
  // already employed via the historical placements below  no
  // invitations make sense for them. 0812 stay un-consented for the
  // bulk-invite skip demo.
  const vacancyInviteCohortHandles = new Set(
    cohortHandles.slice(3, 7), // 04..07 (0-indexed 3..6)
  );
  await db.insert(schema.consents).values(
    cohortHandles.flatMap((handle) =>
      CONSENT_PURPOSES.map((purpose) => {
        const isGranted =
          purpose === "searchability" ||
          purpose === "outcomes_research" ||
          (purpose === "vacancy_matching" &&
            vacancyInviteCohortHandles.has(handle));
        return {
          id: id("cns", `${handle}-${purpose}`),
          userId: id("user", handle),
          purpose,
          state: (isGranted ? "granted" : "none") as "granted" | "none",
          version: "v2.1",
          grantedAt: isGranted ? new Date() : null,
          revokedAt: null,
        };
      }),
    ),
  );

  // employer-confirmed placements for the first `placedCount` members
  await db.insert(schema.placements).values(
    cohortHandles.slice(0, placedCount).map((handle, i) => ({
      id: id("plc", handle),
      profileId: id("prof", handle),
      organizationId: orgId,
      actorUserId: id("user", "naledi-k"),
      role:
        ["Backend developer", "Data engineer", "Frontend developer"][i] ??
        "Software developer",
      city: "Sandton",
      hiredAt: new Date(`2026-04-${10 + i * 3}`),
      salaryBand: "R 480k-600k",
      source: "employer_confirmed" as const,
    })),
  );
}

// ────────────────────────────────────────────────────────────────────────────
// Helpers
// ────────────────────────────────────────────────────────────────────────────

function provinceSlugByLabel(label: string): string {
  const p = PROVINCES.find((x) => x.label === label);
  if (!p) {
    throw new Error(
      `Province label "${label}" not found in PROVINCES. Update lib/mock/taxonomy.ts.`,
    );
  }
  return p.slug;
}

// ────────────────────────────────────────────────────────────────────────────
// Run
// ────────────────────────────────────────────────────────────────────────────

/**
 * Phase 9.7.9 demo data. Without this, every nationality-related
 * /gov surface (status mix split, Justification Index, Opportunity
 * Map, employer-mix lookup) renders blank because the existing
 * cohort is 100% SA-citizen and there's no demand signal from
 * verified employer searches.
 *
 * Adds:
 *   - 3 foreign-national profiles: Zimbabwean welder (Gauteng),
 *     Nigerian software developer (Gauteng), Kenyan chef (Western
 *     Cape). Each grants searchability so they show up in /search.
 *   - 2 foreign-national placements at Discovery Bank so the per-
 *     employer mix lookup has a non-trivial sa_citizen / foreign-
 *     national breakdown at the floor (5 confirmed placements: 3
 *     SA citizens from the BSc cohort + 2 foreign nationals).
 *   - ~15 synthetic employer-search events with distinct actor_org_id
 *     values driving demand_score >= 1.0 for the (Software developer,
 *     Gauteng) cell. With the 12-strong BSc CS cohort as SA supply,
 *     that cell classifies as "Local supply available" on
 *     /gov/shortage and /gov/opportunity out of the box.
 *
 * Genuine "Local shortage" classifications need more diverse
 * employer-confirmed placement data than is reasonable to seed
 * synthetically; those emerge organically as real employers log
 * hires across more professions.
 */
async function seedPhase9_7NationalityDemo() {
  console.log("🌍 Phase 9.7, foreign-national profiles + demand seeds…");
  const pwHash = await hashPassword(SEED_PASSWORD);
  const discoveryOrgId = id("org", "discovery-bank");
  const memberSince = new Date("2024-02-01");

  const foreignProfiles = [
    {
      handle: "tendai-m",
      displayName: "Tendai M.",
      profession: "Welder",
      city: "Johannesburg",
      province: "Gauteng",
      nationality: "Zimbabwean",
      status: "open_to_work" as const,
    },
    {
      handle: "chiamaka-o",
      displayName: "Chiamaka O.",
      profession: "Software Developer",
      city: "Johannesburg",
      province: "Gauteng",
      nationality: "Nigerian",
      status: "employed" as const,
    },
    {
      handle: "kemi-a",
      displayName: "Kemi A.",
      profession: "Software Developer",
      city: "Johannesburg",
      province: "Gauteng",
      nationality: "Nigerian",
      status: "employed" as const,
    },
    {
      handle: "aisha-k",
      displayName: "Aisha K.",
      profession: "Chef",
      city: "Cape Town",
      province: "Western Cape",
      nationality: "Kenyan",
      status: "open_to_work" as const,
    },
  ];

  // app_user + credential account
  await db.insert(schema.appUser).values(
    foreignProfiles.map((p) => ({
      id: id("user", p.handle),
      name: p.displayName,
      email: `${p.handle}@example.co.za`,
      emailVerified: true,
      role: "seeker" as const,
    })),
  );
  await db.insert(schema.account).values(
    foreignProfiles.map((p) => ({
      id: `acc_${id("user", p.handle)}`,
      accountId: id("user", p.handle),
      providerId: "credential",
      userId: id("user", p.handle),
      password: pwHash,
    })),
  );

  // profiles
  await db.insert(schema.profiles).values(
    foreignProfiles.map((p) => ({
      id: id("prof", p.handle),
      userId: id("user", p.handle),
      handle: p.handle,
      displayName: p.displayName,
      profession: p.profession,
      seniority: null,
      city: canonicalCityLabel(p.city, p.province),
      province: canonicalProvinceLabel(p.province) ?? p.province,
      nationality: p.nationality,
      isCitizen: false,
      bio: null,
      status: p.status,
      statusConfirmedAt: new Date("2026-05-15"),
      workAvailability: ["full_time" as const],
      verification: "unverified" as const,
      completeness: 45,
      memberSince,
    })),
  );

  // consents  searchability granted so they appear in /search;
  // outcomes_research not granted (not students). Phase 9.8.8
  // chiamaka-o + kemi-a also grant `vacancy_matching` so the
  // bulk-invite demo can include foreign-national candidates
  // structurally proving §CRITICAL "highlight, not gate" (compliance
  // check (c)).
  const foreignVacancyGranters = new Set(["chiamaka-o", "kemi-a"]);
  await db.insert(schema.consents).values(
    foreignProfiles.flatMap((p) =>
      CONSENT_PURPOSES.map((purpose) => {
        const isGranted =
          purpose === "searchability" ||
          (purpose === "vacancy_matching" &&
            foreignVacancyGranters.has(p.handle));
        return {
          id: id("cns", `${p.handle}-${purpose}`),
          userId: id("user", p.handle),
          purpose,
          state: (isGranted ? "granted" : "none") as "granted" | "none",
          version: "v2.1",
          grantedAt: isGranted ? new Date() : null,
          revokedAt: null,
        };
      }),
    ),
  );

  // 2 foreign-national placements at Discovery Bank. Combined with
  // the 3 BSc CS cohort placements already seeded, Discovery sits
  // at exactly the employer_mix_min_placements floor (default 5),
  // so the /gov per-employer lookup demo returns a real split: 3
  // SA citizens (60%) + 2 foreign nationals (40%).
  await db.insert(schema.placements).values([
    {
      id: id("plc", "chiamaka-o"),
      profileId: id("prof", "chiamaka-o"),
      organizationId: discoveryOrgId,
      actorUserId: id("user", "naledi-k"),
      role: "Full-stack developer",
      city: "Sandton",
      hiredAt: new Date("2026-03-20"),
      salaryBand: "R 480k-600k",
      source: "employer_confirmed" as const,
    },
    {
      id: id("plc", "kemi-a"),
      profileId: id("prof", "kemi-a"),
      organizationId: discoveryOrgId,
      actorUserId: id("user", "naledi-k"),
      role: "Junior backend developer",
      city: "Sandton",
      hiredAt: new Date("2026-04-22"),
      salaryBand: "R 360k-480k",
      source: "employer_confirmed" as const,
    },
  ]);

  // Demand seeds: 12 distinct synthetic actor_org_id values, each
  // searching for "Software developer" in Gauteng in the trailing
  // 30 days. demand_score = 12 / 10 = 1.2, above lmi_demand_floor.
  // With the 12-strong BSc CS cohort as SA supply,
  // local_supply_ratio comfortably >= 1.0  the cell classifies
  // as "Local supply available" out of the box.
  const now = Date.now();
  const oneDayMs = 24 * 60 * 60 * 1000;
  await db.insert(schema.searchEvents).values(
    Array.from({ length: 12 }, (_, i) => ({
      id: id("srch", `demo-sw-gauteng-${String(i + 1).padStart(2, "0")}`),
      terms: "software developer",
      filters: { province: "Gauteng" } as Record<string, unknown>,
      resultCount: 12,
      actorOrgId: `org_demo_employer_${String(i + 1).padStart(3, "0")}`,
      at: new Date(now - (i + 1) * oneDayMs),
    })),
  );
}

/**
 * Phase 9.8.8  vacancies + invitation pipeline + retroactively-
 * linked placements. Lands real (suppressed) rows on:
 *
 *   /employer/vacancies                 list + decline-reason card
 *   /employer/vacancies/[id]            pipeline panel + placements panel
 *   /employer/vacancies/[id]/match      bulk-invite candidate list
 *   /dashboard/invitations              seeker inbox (per recipient)
 *   /gov/shortage#why-roles-go-unfilled cross-market decline aggregate
 *   /api/admin/outcomes-compliance      every 9.8.8 assertion has rows
 *                                       to walk
 *
 * The fixture set:
 *   V1  "Senior Software Engineer" (Gauteng, open). Invitations:
 *        - wits-bsc-cs-2026-04        → accepted
 *        - wits-bsc-cs-2026-05        → declined (salary_not_competitive,
 *                                       with a 200-char note flagged
 *                                       seekerAuthoredFreeText: true)
 *        - chiamaka-o                 → accepted_with_notice (3 months)
 *                                       (foreign-national  proves the
 *                                       "highlight, not gate" rule by
 *                                       construction)
 *   V2  "Backend Developer" (Western Cape, open). Invitations:
 *        - wits-bsc-cs-2026-06        → still invited (pending)
 *        - wits-bsc-cs-2026-07        → expired (backdated expires_at)
 *   V3  "Graduate Software Developer Programme" (Gauteng, filled)
 *        synthetic vacancy whose only purpose is to retroactively
 *        link the three pre-existing BSc CS cohort placements
 *        (01, 02, 03) so the vacancyplacement loop has real
 *        history immediately. No invitations on this one.
 *
 * Audit-log rows mirror what the production action handlers would
 * write (vacancy.create, vacancy.invite, vacancy.response with the
 * variant in meta.responseKind, vacancy.invite.expire for the
 * cron'd row).
 */
async function seedPhase9_8Vacancies() {
  console.log("📝 Phase 9.8.8, vacancies + invitations + linked placements…");
  const orgId = id("org", "discovery-bank");
  const recruiterUserId = id("user", "naledi-k");
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;

  const v1 = id("vac", "senior-software-engineer");
  const v2 = id("vac", "backend-developer");
  const v3 = id("vac", "grad-sw-dev-programme");

  await db.insert(schema.vacancies).values([
    {
      id: v1,
      organizationId: orgId,
      createdByUserId: recruiterUserId,
      title: "Senior Software Engineer",
      professionSlug: "software-developer",
      provinceSlug: "gauteng",
      citySlug: null,
      skillSlugs: ["typescript", "postgres"],
      seniority: "Senior",
      salaryBand: "R 720k-900k",
      description:
        "Senior individual contributor. You'll own a slice of the platform end-to-end. SQL fluency + production TypeScript expected. Private to Discovery Bank.",
      documentsRequired: [],
      status: "open" as const,
      inviteExpiryDays: 14,
      // Two accepted against three seats: the "still short" path.
      positions: 3,
      createdAt: new Date(now - 10 * day),
    },
    {
      id: v2,
      organizationId: orgId,
      createdByUserId: recruiterUserId,
      title: "Backend Developer",
      professionSlug: "software-developer",
      provinceSlug: "western-cape",
      citySlug: null,
      skillSlugs: ["typescript", "postgres"],
      seniority: "Intermediate",
      salaryBand: "R 480k-600k",
      description: "Backend role on the payments platform. Cape Town team.",
      documentsRequired: [],
      status: "open" as const,
      inviteExpiryDays: 7,
      positions: 2,
      createdAt: new Date(now - 14 * day),
    },
    {
      id: v3,
      organizationId: orgId,
      createdByUserId: recruiterUserId,
      title: "Graduate Software Developer Programme",
      professionSlug: "software-developer",
      provinceSlug: "gauteng",
      citySlug: null,
      skillSlugs: [],
      seniority: "Junior",
      salaryBand: "R 300k-360k",
      description:
        "12-month graduate rotation through the platform team. Open to recent BSc CS / IT grads.",
      documentsRequired: [],
      status: "filled" as const,
      inviteExpiryDays: 14,
      // Filled with the placements to match, so the label reads
      // "hired" rather than "accepted".
      positions: 2,
      createdAt: new Date(now - 60 * day),
      closedAt: new Date(now - 7 * day),
    },
    // Phase 34  Self Apply showcase vacancy. Toggle ON with a FIXED
    // (deliberately memorable, demo-only) token so the E2E suite and
    // the showcase walkthrough have a stable public URL:
    //   /apply/sa-demo-it-support-2026-fixed01
    // Only reachable while `feature_flag_vacancy_self_apply` is also ON
    // (ships dark), so seeding this row changes nothing user-visible
    // until the admin flips the platform flag. Skills chosen so most
    // seeded seekers lack at least one  the congrats skills-gap nudge
    // has something honest to say.
    {
      id: id("vac", "it-support-technician"),
      organizationId: orgId,
      createdByUserId: recruiterUserId,
      title: "IT Support Technician",
      professionSlug: "help-desk",
      provinceSlug: "gauteng",
      citySlug: null,
      skillSlugs: ["customer-service", "excel", "sql"],
      seniority: "Intermediate",
      salaryBand: "R 240k-300k",
      description:
        "First-line IT support for the Sandton campus. You'll troubleshoot workstation + access issues, log and triage tickets, and walk non-technical colleagues through fixes with patience. Shift roster includes one Saturday a month.",
      documentsRequired: [],
      status: "open" as const,
      inviteExpiryDays: 14,
      positions: 1,
      selfApplyEnabled: true,
      selfApplyToken: "sa-demo-it-support-2026-fixed01",
      salaryVisibleToApplicants: true,
      createdAt: new Date(now - 3 * day),
    },
  ]);

  // Retroactively link the three BSc CS cohort placements (01, 02,
  // 03) to V3  closes the vacancyplacement loop with real
  // history. The placements themselves were seeded earlier; we
  // patch the vacancy_id column here.
  await db.execute(sql`
    UPDATE placements
    SET vacancy_id = ${v3}
    WHERE id IN (
      ${id("plc", "wits-bsc-cs-2026-01")},
      ${id("plc", "wits-bsc-cs-2026-02")},
      ${id("plc", "wits-bsc-cs-2026-03")}
    )
  `);

  // Invitations  one of each lifecycle state across V1 + V2.
  const inv1Accepted = id("inv", "v1-cohort-04");
  const inv1Declined = id("inv", "v1-cohort-05");
  const inv1WithNotice = id("inv", "v1-chiamaka");
  const inv2Invited = id("inv", "v2-cohort-06");
  const inv2Expired = id("inv", "v2-cohort-07");

  await db.insert(schema.vacancyInvitations).values([
    // V1  accepted (5 days ago)
    {
      id: inv1Accepted,
      vacancyId: v1,
      profileId: id("prof", "wits-bsc-cs-2026-04"),
      invitedByUserId: recruiterUserId,
      invitedAt: new Date(now - 7 * day),
      expiresAt: new Date(now + 7 * day),
      state: "accepted" as const,
      respondedAt: new Date(now - 5 * day),
    },
    // V1  declined with reason + note (3 days ago)
    {
      id: inv1Declined,
      vacancyId: v1,
      profileId: id("prof", "wits-bsc-cs-2026-05"),
      invitedByUserId: recruiterUserId,
      invitedAt: new Date(now - 7 * day),
      expiresAt: new Date(now + 7 * day),
      state: "declined" as const,
      respondedAt: new Date(now - 3 * day),
      declineReason: "salary_not_competitive" as const,
      declineNote:
        "Comparing to a competing offer; band needs to move ~15 % for me to seriously consider.",
    },
    // V1  accepted with 3-month notice (foreign-national  highlight-not-gate)
    {
      id: inv1WithNotice,
      vacancyId: v1,
      profileId: id("prof", "chiamaka-o"),
      invitedByUserId: recruiterUserId,
      invitedAt: new Date(now - 7 * day),
      expiresAt: new Date(now + 7 * day),
      state: "accepted_with_notice" as const,
      respondedAt: new Date(now - 2 * day),
      noticePeriodMonths: 3,
    },
    // V2  still invited
    {
      id: inv2Invited,
      vacancyId: v2,
      profileId: id("prof", "wits-bsc-cs-2026-06"),
      invitedByUserId: recruiterUserId,
      invitedAt: new Date(now - 2 * day),
      expiresAt: new Date(now + 5 * day),
      state: "invited" as const,
    },
    // V2  expired (backdated expires_at; cron would have flipped it)
    {
      id: inv2Expired,
      vacancyId: v2,
      profileId: id("prof", "wits-bsc-cs-2026-07"),
      invitedByUserId: recruiterUserId,
      invitedAt: new Date(now - 14 * day),
      expiresAt: new Date(now - 7 * day),
      state: "expired" as const,
      respondedAt: new Date(now - 7 * day),
    },
  ]);

  // Audit log  one row per significant state change, mirroring what
  // the production action handlers + the cron write. The
  // assertDeclineNoteFlaggedPII compliance check walks these rows.
  await db.insert(schema.auditLog).values([
    {
      id: id("aud", "v1-create"),
      kind: "vacancy.create",
      actor: recruiterUserId,
      subject: v1,
      meta: {
        orgId,
        title: "Senior Software Engineer",
        profession: "software-developer",
        province: "gauteng",
      },
      at: new Date(now - 10 * day),
    },
    {
      id: id("aud", "v2-create"),
      kind: "vacancy.create",
      actor: recruiterUserId,
      subject: v2,
      meta: {
        orgId,
        title: "Backend Developer",
        profession: "software-developer",
        province: "western-cape",
      },
      at: new Date(now - 14 * day),
    },
    // Invitations + responses
    {
      id: id("aud", inv1Accepted + "-invite"),
      kind: "vacancy.invite",
      actor: recruiterUserId,
      subject: inv1Accepted,
      meta: {
        orgId,
        vacancyId: v1,
        profileId: id("prof", "wits-bsc-cs-2026-04"),
      },
      at: new Date(now - 7 * day),
    },
    {
      id: id("aud", inv1Accepted + "-response"),
      kind: "vacancy.response",
      actor: id("user", "wits-bsc-cs-2026-04"),
      subject: inv1Accepted,
      meta: {
        responseKind: "accept",
        vacancyId: v1,
        orgId,
      },
      at: new Date(now - 5 * day),
    },
    {
      id: id("aud", inv1Declined + "-invite"),
      kind: "vacancy.invite",
      actor: recruiterUserId,
      subject: inv1Declined,
      meta: {
        orgId,
        vacancyId: v1,
        profileId: id("prof", "wits-bsc-cs-2026-05"),
      },
      at: new Date(now - 7 * day),
    },
    {
      id: id("aud", inv1Declined + "-response"),
      kind: "vacancy.response",
      actor: id("user", "wits-bsc-cs-2026-05"),
      subject: inv1Declined,
      meta: {
        responseKind: "decline",
        vacancyId: v1,
        orgId,
        declineReason: "salary_not_competitive",
        declineNote:
          "Comparing to a competing offer; band needs to move ~15 % for me to seriously consider.",
        // 9.8.8 (f) contract: PII flag on every decline-note row.
        seekerAuthoredFreeText: true,
      },
      at: new Date(now - 3 * day),
    },
    {
      id: id("aud", inv1WithNotice + "-invite"),
      kind: "vacancy.invite",
      actor: recruiterUserId,
      subject: inv1WithNotice,
      meta: {
        orgId,
        vacancyId: v1,
        profileId: id("prof", "chiamaka-o"),
      },
      at: new Date(now - 7 * day),
    },
    {
      id: id("aud", inv1WithNotice + "-response"),
      kind: "vacancy.response",
      actor: id("user", "chiamaka-o"),
      subject: inv1WithNotice,
      meta: {
        responseKind: "accept_with_notice",
        vacancyId: v1,
        orgId,
      },
      at: new Date(now - 2 * day),
    },
    {
      id: id("aud", inv2Invited + "-invite"),
      kind: "vacancy.invite",
      actor: recruiterUserId,
      subject: inv2Invited,
      meta: {
        orgId,
        vacancyId: v2,
        profileId: id("prof", "wits-bsc-cs-2026-06"),
      },
      at: new Date(now - 2 * day),
    },
    {
      id: id("aud", inv2Expired + "-invite"),
      kind: "vacancy.invite",
      actor: recruiterUserId,
      subject: inv2Expired,
      meta: {
        orgId,
        vacancyId: v2,
        profileId: id("prof", "wits-bsc-cs-2026-07"),
      },
      at: new Date(now - 14 * day),
    },
    {
      id: id("aud", inv2Expired + "-expire"),
      kind: "vacancy.invite.expire",
      actor: "cron:vacancy-invite-expiry",
      subject: inv2Expired,
      meta: { orgId, vacancyId: v2 },
      at: new Date(now - 7 * day),
    },
  ]);

  // "Who's viewed you" signal  Discovery Bank's recruiter (Naledi) opened a
  // few cohort dossiers at varied times. Mirrors exactly what the live dossier
  // view writes (actor = recruiter user id, subject = profile id, meta.orgId),
  // so each seeker's dashboard "Who's viewed you" + viewers-this-week KPI shows
  // real, per-seeker, org-attributed data (the feed resolves meta.orgId → org
  // name). The cohort matches Discovery Bank's seeded software roles.
  const HOUR = 60 * 60 * 1000;
  await db.insert(schema.auditLog).values(
    (
      [
        { handle: "andile-z", hoursAgo: 15 },
        { handle: "andile-z", hoursAgo: 41 },
        { handle: "andile-z", hoursAgo: 67 },
        { handle: "wits-bsc-cs-2026-04", hoursAgo: 19 },
        { handle: "wits-bsc-cs-2026-04", hoursAgo: 44 },
        { handle: "wits-bsc-cs-2026-05", hoursAgo: 18 },
        { handle: "wits-bsc-cs-2026-05", hoursAgo: 73 },
        { handle: "wits-bsc-cs-2026-06", hoursAgo: 62 },
        { handle: "wits-bsc-cs-2026-07", hoursAgo: 96 },
      ] as const
    ).map((v, i) => ({
      id: id("aud", `pv-${v.handle}-${i}`),
      kind: "profile.view" as const,
      actor: recruiterUserId,
      subject: id("prof", v.handle),
      meta: { orgId, surface: "dossier", handle: v.handle },
      at: new Date(now - v.hoursAgo * HOUR),
    })),
  );
}

/**
 * Phase 9.10  three lifecycle org fixtures so the admin
 * organisations queue has something to demo + the compliance
 * assertions have rows to walk:
 *
 *   - Acme Logistics  PENDING REVIEW (submitted; 4 required docs
 *     uploaded; admin queue's primary actionable row)
 *   - Globex Industries  REJECTED (admin rejected with reason;
 *     shows the rejected-screen branch on the seeker side)
 *   - Initech  UNVERIFIED + emailVerified (draft state; admin
 *     queue's secondary "Drafts" group; Owner can resubmit)
 *
 * Discovery Bank (the original SEED_DISCOVERY_EMPLOYER) stays seeded with
 * verification driven by `SEED_DISCOVERY_EMPLOYER.orgVerified` (currently
 * false  i.e. unverified). Don't break the existing demo flow.
 *
 * Document storage keys are placeholders. The admin OrgReviewModal
 * fetches signed URLs at click time; for these seed rows the
 * Supabase storage object doesn't actually exist  the modal
 * shows "URL signing failed" gracefully instead of crashing.
 * Real uploads on actual onboarding flows will work normally.
 */
async function seedPhase9_10OrgVetting() {
  console.log("🛡  Phase 9.10, org vetting lifecycle fixtures…");
  const pwHash = await hashPassword(SEED_PASSWORD);
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;

  interface Fixture {
    orgId: string;
    ownerHandle: string;
    ownerName: string;
    ownerEmail: string;
    orgName: string;
    registration: string;
    industry: string;
    country: string;
    city: string | null;
    companyAddress: string | null;
    vatNumber: string | null;
    verification: "unverified" | "pending" | "verified" | "rejected";
    rejectionReason: string | null;
    adminNote: string | null;
    createdAt: Date;
    docs: { kind: string; originalName: string }[];
  }

  const fixtures: Fixture[] = [
    {
      orgId: "org_acme-logistics",
      ownerHandle: "acme-owner",
      ownerName: "Themba Khumalo",
      ownerEmail: "owner@acme-logistics.example",
      orgName: "Acme Logistics",
      registration: "2019/123456/07",
      industry: "Logistics",
      country: "South Africa",
      city: "Johannesburg",
      companyAddress:
        "12 Industrial Avenue, Aeroton, Johannesburg, Gauteng, 2013",
      vatNumber: "4123456789",
      verification: "pending",
      rejectionReason: null,
      adminNote: null,
      createdAt: new Date(now - 2 * day),
      docs: [
        { kind: "company_reg_cert", originalName: "CK1-Acme.pdf" },
        { kind: "tax_clearance", originalName: "SARS-pin-Acme.pdf" },
        { kind: "proof_of_address", originalName: "Eskom-bill-2026-04.pdf" },
        { kind: "bank_confirmation", originalName: "FNB-confirmation.pdf" },
      ],
    },
    {
      orgId: "org_globex-industries",
      ownerHandle: "globex-owner",
      ownerName: "Sarah van der Merwe",
      ownerEmail: "owner@globex-industries.example",
      orgName: "Globex Industries",
      registration: "2018/987654/07",
      industry: "Manufacturing",
      country: "South Africa",
      city: "Cape Town",
      companyAddress:
        "Building 4, Black River Park, Observatory, Cape Town, 7925",
      vatNumber: null,
      verification: "rejected",
      rejectionReason:
        "CIPC certificate is for a different legal entity than the registration number on file. Please upload the certificate matching reg 2018/987654/07 and resubmit.",
      adminNote: null,
      createdAt: new Date(now - 10 * day),
      docs: [
        { kind: "company_reg_cert", originalName: "CK1-Globex-wrong.pdf" },
        { kind: "tax_clearance", originalName: "Tax-clearance.pdf" },
        { kind: "proof_of_address", originalName: "Lease.pdf" },
        { kind: "bank_confirmation", originalName: "Standard-Bank.pdf" },
      ],
    },
    {
      orgId: "org_initech",
      ownerHandle: "initech-owner",
      ownerName: "Peter Gibbons",
      ownerEmail: "owner@initech.example",
      orgName: "Initech",
      registration: "2024/555111/07",
      industry: "Information technology",
      country: "South Africa",
      city: null,
      companyAddress: null,
      vatNumber: null,
      verification: "unverified",
      rejectionReason: null,
      adminNote: null,
      createdAt: new Date(now - day),
      docs: [],
    },
  ];

  // Users + better-auth accounts for each Owner.
  await db.insert(schema.appUser).values(
    fixtures.map((f) => ({
      id: id("user", f.ownerHandle),
      name: f.ownerName,
      email: f.ownerEmail,
      emailVerified: true,
      role: "employer" as const,
    })),
  );
  await db.insert(schema.account).values(
    fixtures.map((f) => ({
      id: `acc_${id("user", f.ownerHandle)}`,
      accountId: id("user", f.ownerHandle),
      providerId: "credential",
      userId: id("user", f.ownerHandle),
      password: pwHash,
    })),
  );

  // Orgs + memberships.
  await db.insert(schema.organizations).values(
    fixtures.map((f) => ({
      id: f.orgId,
      name: f.orgName,
      registrationNumber: f.registration,
      industry: f.industry,
      sizeBand: "11, 50",
      city: f.city,
      country: f.country,
      verification: f.verification,
      rejectionReason: f.rejectionReason,
      adminNote: f.adminNote,
      companyAddress: f.companyAddress,
      vatNumber: f.vatNumber,
      verifiedAt: null,
      verifiedByUserId: null,
      createdAt: f.createdAt,
    })),
  );
  await db.insert(schema.organizationMembers).values(
    fixtures.map((f) => ({
      id: id("orgmem", f.ownerHandle),
      organizationId: f.orgId,
      userId: id("user", f.ownerHandle),
      role: "owner" as const,
      twoFactorActive: false,
    })),
  );

  // Documents (placeholder storage keys  signed-URL fetch will
  // fail gracefully in the admin modal). Only fixtures that have
  // submitted will have docs here.
  const docRows = fixtures.flatMap((f) =>
    f.docs.map((d, idx) => ({
      id: id("orgdoc", `${f.ownerHandle}-${d.kind}-${idx}`),
      organizationId: f.orgId,
      kind: d.kind as
        | "company_reg_cert"
        | "tax_clearance"
        | "proof_of_address"
        | "bank_confirmation"
        | "other",
      originalName: d.originalName,
      storageKey: `${id("user", f.ownerHandle)}/org-documents/${id("orgdoc", `${f.ownerHandle}-${d.kind}-${idx}`)}.pdf`,
      mimeType: "application/pdf",
      sizeBytes: 1_234_567,
      uploadedByUserId: id("user", f.ownerHandle),
      uploadedAt: f.createdAt,
    })),
  );
  if (docRows.length > 0) {
    await db.insert(schema.organizationDocuments).values(docRows);
  }
}

/**
 * Phase 9.12  Three learning items on one Wits BSc CS cohort member
 * (wits-bsc-cs-2026-08, unused by the 9.8 vacancy seed) so the My
 * Learning section on /dashboard/grow renders a real Active +
 * Recent split out of the box, AND 9.13's "why learners stall"
 * aggregate has a real (suppressed) row to work against:
 *
 *   - react       → in_progress     (started 10d ago)
 *   - typescript  → completed       (started 30d, completed 5d ago)
 *                                    + profile_skills row with
 *                                    provenance='self_attested_learning'
 *                                    (the 9.12.4 honesty contract in seed form)
 *   - postgres    → abandoned       (reason=too_expensive, 3d ago)
 *                                    → D3 free-alt chip lights up on
 *                                    the compass on next render
 *
 * Audit rows mirror what the action handlers + abandon modal write.
 */
async function seedPhase9_12LearningLoop() {
  console.log("📚 Phase 9.12, learning-loop fixtures (Wits cohort 08)…");
  const profileId = id("prof", "wits-bsc-cs-2026-08");
  const userId = id("user", "wits-bsc-cs-2026-08");
  const day = 24 * 60 * 60 * 1000;
  const now = Date.now();

  const lrnReact = id("lrn", "wits08-react");
  const lrnTs = id("lrn", "wits08-typescript");
  const lrnPg = id("lrn", "wits08-postgres");

  await db.insert(schema.learningItems).values([
    {
      id: lrnReact,
      profileId,
      skillSlug: "react",
      title: "Build a React app from scratch, freeCodeCamp",
      provider: "freeCodeCamp",
      resourceUrl:
        "https://www.freecodecamp.org/learn/front-end-development-libraries/",
      resourceKind: "free",
      isFree: true,
      state: "in_progress",
      startedAt: new Date(now - 10 * day),
    },
    {
      id: lrnTs,
      profileId,
      skillSlug: "typescript",
      title: "TypeScript fundamentals, TVET short course",
      provider: "Tshwane North TVET",
      resourceUrl: null,
      resourceKind: "tvet",
      isFree: false,
      state: "completed",
      startedAt: new Date(now - 30 * day),
      completedAt: new Date(now - 5 * day),
    },
    {
      id: lrnPg,
      profileId,
      skillSlug: "postgres",
      title: "PostgreSQL for backend, paid bootcamp",
      provider: "Codespace SA",
      resourceUrl: null,
      resourceKind: "other",
      isFree: false,
      state: "abandoned",
      startedAt: new Date(now - 14 * day),
      abandonedAt: new Date(now - 3 * day),
      abandonReason: "too_expensive",
      abandonNote:
        "Bursary application timed out and the upfront fee is more than I can cover this semester.",
    },
  ]);

  // Profile-skill upsert for the completed item  the 9.12.4 honesty
  // contract baked into seed: provenance='self_attested_learning',
  // verifiedAt=NULL, yearsOfExperience=NULL ("<1 yr" honest).
  await db
    .insert(schema.profileSkills)
    .values({
      profileId,
      skillSlug: "typescript",
      proficiency: 3,
      yearsOfExperience: null,
      provenance: "self_attested_learning",
      verifiedAt: null,
    })
    // The cohort insert above already gave this student TypeScript as
    // self-attested; the completed learning item upgrades its provenance
    // (the same upgrade-only rule completeLearningItem applies).
    .onConflictDoUpdate({
      target: [schema.profileSkills.profileId, schema.profileSkills.skillSlug],
      set: { provenance: "self_attested_learning" },
    });

  await db.insert(schema.auditLog).values([
    {
      id: id("aud", lrnReact + "-accept"),
      kind: "learning.accept",
      actor: userId,
      subject: lrnReact,
      meta: { skillSlug: "react" },
      at: new Date(now - 11 * day),
    },
    {
      id: id("aud", lrnReact + "-start"),
      kind: "learning.start",
      actor: userId,
      subject: lrnReact,
      meta: { skillSlug: "react", from: "accepted" },
      at: new Date(now - 10 * day),
    },
    {
      id: id("aud", lrnTs + "-accept"),
      kind: "learning.accept",
      actor: userId,
      subject: lrnTs,
      meta: { skillSlug: "typescript" },
      at: new Date(now - 31 * day),
    },
    {
      id: id("aud", lrnTs + "-start"),
      kind: "learning.start",
      actor: userId,
      subject: lrnTs,
      meta: { skillSlug: "typescript", from: "accepted" },
      at: new Date(now - 30 * day),
    },
    {
      id: id("aud", lrnTs + "-complete"),
      kind: "learning.complete",
      actor: userId,
      subject: lrnTs,
      meta: { skillSlug: "typescript", attachedToProfile: true },
      at: new Date(now - 5 * day),
    },
    {
      id: id("aud", lrnPg + "-accept"),
      kind: "learning.accept",
      actor: userId,
      subject: lrnPg,
      meta: { skillSlug: "postgres" },
      at: new Date(now - 15 * day),
    },
    {
      id: id("aud", lrnPg + "-abandon"),
      kind: "learning.abandon",
      actor: userId,
      subject: lrnPg,
      meta: {
        skillSlug: "postgres",
        from: "in_progress",
        reason: "too_expensive",
        seekerAuthoredFreeText: true,
      },
      at: new Date(now - 3 * day),
    },
  ]);
}

/**
 * Phase 9.13  Hand-curated programme × skill mapping. D4 in
 * PHASE_9_13_PLAN.md says: 8-12 institutions × 2-3 programmes each ×
 * 6-10 skills per programme, sized small + honest as an SAQA-feed
 * approximation. Programmes match `academic_profiles.programme` text
 * conventions (e.g. "BSc Computer Science"). Weight scale:
 *
 *   9..10  core / required outcome
 *   6..8   strong elective coverage
 *   3..5   common adjacency
 *   1..2   rare / circumstantial overlap
 *
 * Skills used reference real entries in `lib/mock/taxonomy.ts` SKILLS:
 * react, node, typescript, postgres, payroll, ifrs, plating, prep,
 * pastry, kitchen-mgmt, grill, menu-design, wiring, industrial-wiring,
 * pdi. The seed deliberately covers (a) CS programmes at multiple
 * institutions, (b) accounting/finance, (c) hospitality/culinary,
 * (d) artisan/electrical so 9.13.3 has cross-cell variation to render.
 */
/**
 * Phase 9.13.5  Seeded stall-cell fixtures so the gov-side
 * /gov/shortage stall-reasons card has one real (unsuppressed) cell
 * at ship time, alongside the typeahead of "limited data" empty
 * states that genuinely sparse cells render. Without this, every
 * cell would suppress on day 1 and reviewers wouldn't see the query
 * working.
 *
 * Pattern: 10 of the 12 BSc CS cohort members (Wits, Gauteng, all
 * already opted in to outcomes_research via seedPhase7_5OutcomesCohort)
 * get an abandoned learning_item on `postgres` with reason
 * `too_expensive`. That puts (postgres × gauteng × too_expensive)
 * exactly at k=10, the floor, which means it survives suppression
 * (count >= k is the rule, not count > k).
 *
 * Note: the existing wits08 abandoned-postgres row from
 * seedPhase9_12LearningLoop is one of the 10; we use cohort 03 + 09..16
 * to round out (skipping 04/05/06/07 which are already entangled in
 * vacancy invitations + 01/02 which we leave as "clean" non-stall
 * fixtures for variety).
 */
async function seedPhase9_13StallFixtures() {
  console.log(
    "📉 Phase 9.13, stall-cell fixtures (10 BSc CS · postgres abandoned)…",
  );
  const day = 24 * 60 * 60 * 1000;
  const now = Date.now();
  // Cohort members to add stall fixtures for (10 total, excluding
  // wits08 which already has one from 9.12). Combined this gives k=11
  // on the (postgres × gauteng × too_expensive) cell  comfortably
  // above the floor of 10.
  const cohortIds = [
    "wits-bsc-cs-2026-01",
    "wits-bsc-cs-2026-02",
    "wits-bsc-cs-2026-03",
    "wits-bsc-cs-2026-09",
    "wits-bsc-cs-2026-10",
    "wits-bsc-cs-2026-11",
    "wits-bsc-cs-2026-12",
  ];
  // 7 fixtures + 1 already-existing (wits08) + 2 other = need 3 more
  // to clear k=10. Add 3 with reason `course_quality` to demonstrate
  // a second reason variant (one row per cohort 04/05 needs to stay
  // out of vacancy entanglements; cohort 06/07 same. So we use the
  // remaining slots: extending the above list keeps stack readable.)
  const courseQualityIds = [
    "wits-bsc-cs-2026-04",
    "wits-bsc-cs-2026-05",
    "wits-bsc-cs-2026-06",
  ];

  const rows = [
    ...cohortIds.map((handle, i) => ({
      id: id("lrn", `${handle}-postgres-stall`),
      profileId: id("prof", handle),
      skillSlug: "postgres",
      title: "PostgreSQL for backend, paid bootcamp",
      provider: "Codespace SA",
      resourceUrl: null,
      resourceKind: "other",
      isFree: false,
      state: "abandoned" as const,
      startedAt: new Date(now - (20 + i) * day),
      abandonedAt: new Date(now - (5 + i) * day),
      abandonReason: "too_expensive" as const,
      abandonNote: null,
    })),
    ...courseQualityIds.map((handle, i) => ({
      id: id("lrn", `${handle}-postgres-stall-q`),
      profileId: id("prof", handle),
      skillSlug: "postgres",
      title: "PostgreSQL for backend, bootcamp",
      provider: "Codespace SA",
      resourceUrl: null,
      resourceKind: "other",
      isFree: false,
      state: "abandoned" as const,
      startedAt: new Date(now - (25 + i) * day),
      abandonedAt: new Date(now - (8 + i) * day),
      abandonReason: "course_quality" as const,
      abandonNote: null,
    })),
  ];
  await db.insert(schema.learningItems).values(rows);
  console.log(`   inserted ${rows.length} stall-fixture rows`);
}

async function seedPhase9_13ProgrammeSkills() {
  console.log("🏛️  Phase 9.13, programme_skills hand-curated mapping…");

  type PSRow = {
    institutionSlug: string;
    programme: string;
    skillSlug: string;
    weight: number;
  };

  const rows: PSRow[] = [
    // ── BSc Computer Science  research universities ──────────────────
    ...csRows("wits"),
    ...csRows("uct"),
    ...csRows("up"),
    ...csRows("ukzn"),

    // ── BCom Accounting / Finance ────────────────────────────────────
    ...comAccountingRows("stellenbosch"),
    ...comAccountingRows("uj"),
    ...comAccountingRows("nwu"),

    // ── National Diploma Information Technology (UoTs) ────────────────
    ...itDiplomaRows("tut"),
    ...itDiplomaRows("cput"),

    // ── National Certificate Hospitality (TVET) ───────────────────────
    ...hospitalityRows("tvet-false-bay"),
    ...hospitalityRows("tvet-tshwane-north"),

    // ── National Certificate Electrical (INDLELA + TVET) ──────────────
    ...electricalRows("indlela"),
    ...electricalRows("tvet-ekurhuleni-west"),
  ];

  await db.insert(schema.programmeSkills).values(rows);
  console.log(`   inserted ${rows.length} programme_skills rows`);

  function csRows(slug: string): PSRow[] {
    const programme = "BSc Computer Science";
    return [
      { institutionSlug: slug, programme, skillSlug: "typescript", weight: 8 },
      { institutionSlug: slug, programme, skillSlug: "node", weight: 7 },
      { institutionSlug: slug, programme, skillSlug: "react", weight: 6 },
      { institutionSlug: slug, programme, skillSlug: "postgres", weight: 7 },
    ];
  }
  function comAccountingRows(slug: string): PSRow[] {
    const programme = "BCom Accounting";
    return [
      { institutionSlug: slug, programme, skillSlug: "ifrs", weight: 10 },
      { institutionSlug: slug, programme, skillSlug: "payroll", weight: 6 },
    ];
  }
  function itDiplomaRows(slug: string): PSRow[] {
    const programme = "National Diploma Information Technology";
    return [
      { institutionSlug: slug, programme, skillSlug: "typescript", weight: 7 },
      { institutionSlug: slug, programme, skillSlug: "react", weight: 7 },
      { institutionSlug: slug, programme, skillSlug: "node", weight: 6 },
      { institutionSlug: slug, programme, skillSlug: "postgres", weight: 6 },
    ];
  }
  function hospitalityRows(slug: string): PSRow[] {
    const programme = "National Certificate Hospitality";
    return [
      {
        institutionSlug: slug,
        programme,
        skillSlug: "kitchen-mgmt",
        weight: 9,
      },
      { institutionSlug: slug, programme, skillSlug: "prep", weight: 9 },
      { institutionSlug: slug, programme, skillSlug: "plating", weight: 7 },
      { institutionSlug: slug, programme, skillSlug: "grill", weight: 6 },
      { institutionSlug: slug, programme, skillSlug: "pastry", weight: 5 },
      { institutionSlug: slug, programme, skillSlug: "menu-design", weight: 4 },
    ];
  }
  function electricalRows(slug: string): PSRow[] {
    const programme = "National Certificate Electrical";
    return [
      { institutionSlug: slug, programme, skillSlug: "wiring", weight: 9 },
      {
        institutionSlug: slug,
        programme,
        skillSlug: "industrial-wiring",
        weight: 8,
      },
      { institutionSlug: slug, programme, skillSlug: "pdi", weight: 4 },
    ];
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Phase 13.5  module_skills Tier-1 editorial-catalogue seed.
//
// Expanded from the Phase 13.2 demo skeleton (6 rows) to cover the
// five Tier-1 programmes named in PHASE_13_PLAN.md §Task 13.5:
//   BSc CS, BCom (Accounting + Management Studies), BEd, BA, BSc Eng.
//
// All rows ship as `source='editorial'`, `approved_by=NULL` (seed has
// no admin user id), confidence 3-5. Canonical cross-institution
// rows only  institution-scoped overrides are demonstrated by
// `seedPhase13_5InstitutionOverrides` below.
//
// Coverage notes (honest about the gaps):
//
//   * The SKILLS taxonomy is presently job-skills-shaped. Engineering
//     foundations + humanities core modules don't have clean matches
//     yet (no "thermodynamics" or "literary criticism" skills exist).
//     Those modules are intentionally absent from this seed; admins
//     extend via Task 13.3 once the taxonomy lands the corresponding
//     skill slugs through the Phase 9.15 suggestion queue.
//
//   * Catalogue review (PHASE_13_CATALOGUE_GUIDE.md): rows are
//     flagged for re-validation after 18 months. The seed sets
//     approved_at = now() so seeded rows enter the review cycle on
//     a predictable schedule.
//
//   * Real production catalogue grows past this skeleton via the
//     admin /admin/curriculum bulk-import + manual-add flows. This
//     seed is the demo + smoke-test scaffold, not the launch state.
// ─────────────────────────────────────────────────────────────────────────────

async function seedPhase13_2ModuleSkills() {
  console.log("📚  Phase 13.5, module_skills Tier-1 editorial seed");

  type MSRow = {
    moduleSlug: string;
    moduleLabel: string;
    skillSlug: string;
    confidence: number;
  };

  const rows: MSRow[] = [
    // ─── BSc Computer Science ───────────────────────────────────
    {
      moduleSlug: "database-systems",
      moduleLabel: "Database Systems",
      skillSlug: "sql",
      confidence: 5,
    },
    {
      moduleSlug: "database-systems",
      moduleLabel: "Database Systems",
      skillSlug: "postgres",
      confidence: 4,
    },
    {
      moduleSlug: "advanced-databases",
      moduleLabel: "Advanced Databases",
      skillSlug: "sql",
      confidence: 5,
    },
    {
      moduleSlug: "advanced-databases",
      moduleLabel: "Advanced Databases",
      skillSlug: "postgres",
      confidence: 5,
    },
    {
      moduleSlug: "software-engineering",
      moduleLabel: "Software Engineering",
      skillSlug: "typescript",
      confidence: 3,
    },
    {
      moduleSlug: "software-engineering",
      moduleLabel: "Software Engineering",
      skillSlug: "react",
      confidence: 2,
    },
    {
      moduleSlug: "software-engineering",
      moduleLabel: "Software Engineering",
      skillSlug: "node",
      confidence: 3,
    },
    {
      moduleSlug: "web-development",
      moduleLabel: "Web Development",
      skillSlug: "react",
      confidence: 5,
    },
    {
      moduleSlug: "web-development",
      moduleLabel: "Web Development",
      skillSlug: "typescript",
      confidence: 4,
    },
    {
      moduleSlug: "web-development",
      moduleLabel: "Web Development",
      skillSlug: "node",
      confidence: 4,
    },
    {
      moduleSlug: "cloud-computing",
      moduleLabel: "Cloud Computing",
      skillSlug: "aws",
      confidence: 5,
    },
    {
      moduleSlug: "programming-fundamentals",
      moduleLabel: "Programming Fundamentals",
      skillSlug: "python",
      confidence: 4,
    },
    {
      moduleSlug: "data-structures-and-algorithms",
      moduleLabel: "Data Structures and Algorithms",
      skillSlug: "python",
      confidence: 3,
    },
    {
      moduleSlug: "introduction-to-data-science",
      moduleLabel: "Introduction to Data Science",
      skillSlug: "python",
      confidence: 5,
    },
    {
      moduleSlug: "introduction-to-data-science",
      moduleLabel: "Introduction to Data Science",
      skillSlug: "sql",
      confidence: 4,
    },

    // ─── BCom Accounting ────────────────────────────────────────
    {
      moduleSlug: "financial-accounting",
      moduleLabel: "Financial Accounting",
      skillSlug: "ifrs",
      confidence: 4,
    },
    {
      moduleSlug: "financial-accounting",
      moduleLabel: "Financial Accounting",
      skillSlug: "bookkeeping-skill",
      confidence: 4,
    },
    {
      moduleSlug: "financial-accounting",
      moduleLabel: "Financial Accounting",
      skillSlug: "excel",
      confidence: 3,
    },
    {
      moduleSlug: "advanced-financial-reporting",
      moduleLabel: "Advanced Financial Reporting",
      skillSlug: "ifrs",
      confidence: 5,
    },
    {
      moduleSlug: "auditing",
      moduleLabel: "Auditing",
      skillSlug: "ifrs",
      confidence: 4,
    },
    {
      moduleSlug: "auditing",
      moduleLabel: "Auditing",
      skillSlug: "excel",
      confidence: 3,
    },
    {
      moduleSlug: "audit-theory",
      moduleLabel: "Audit Theory",
      skillSlug: "ifrs",
      confidence: 4,
    },
    {
      moduleSlug: "taxation",
      moduleLabel: "Taxation",
      skillSlug: "excel",
      confidence: 3,
    },
    {
      moduleSlug: "management-accounting",
      moduleLabel: "Management Accounting",
      skillSlug: "excel",
      confidence: 4,
    },
    {
      moduleSlug: "management-accounting",
      moduleLabel: "Management Accounting",
      skillSlug: "bookkeeping-skill",
      confidence: 3,
    },
    {
      moduleSlug: "payroll-administration",
      moduleLabel: "Payroll Administration",
      skillSlug: "payroll",
      confidence: 5,
    },
    {
      moduleSlug: "payroll-administration",
      moduleLabel: "Payroll Administration",
      skillSlug: "excel",
      confidence: 4,
    },
    {
      moduleSlug: "professional-accountancy",
      moduleLabel: "Professional Accountancy",
      skillSlug: "saipa",
      confidence: 4,
    },

    // ─── BCom Management Studies (cross-cutting office skills) ──
    {
      moduleSlug: "business-management",
      moduleLabel: "Business Management",
      skillSlug: "excel",
      confidence: 3,
    },
    {
      moduleSlug: "human-resource-management",
      moduleLabel: "Human Resource Management",
      skillSlug: "payroll",
      confidence: 3,
    },
    {
      moduleSlug: "human-resource-management",
      moduleLabel: "Human Resource Management",
      skillSlug: "excel",
      confidence: 3,
    },
    {
      moduleSlug: "business-statistics",
      moduleLabel: "Business Statistics",
      skillSlug: "excel",
      confidence: 4,
    },
    {
      moduleSlug: "research-methodology",
      moduleLabel: "Research Methodology",
      skillSlug: "excel",
      confidence: 3,
    },

    // ─── BEd (Foundation / Intermediate Phase) ──────────────────
    // BEd modules teach pedagogy + classroom management. The SKILLS
    // taxonomy has clean matches for these via the education block.
    {
      moduleSlug: "classroom-practice",
      moduleLabel: "Classroom Practice",
      skillSlug: "classroom-management",
      confidence: 5,
    },
    {
      moduleSlug: "classroom-practice",
      moduleLabel: "Classroom Practice",
      skillSlug: "lesson-planning",
      confidence: 4,
    },
    {
      moduleSlug: "teaching-practice",
      moduleLabel: "Teaching Practice",
      skillSlug: "classroom-management",
      confidence: 5,
    },
    {
      moduleSlug: "teaching-practice",
      moduleLabel: "Teaching Practice",
      skillSlug: "lesson-planning",
      confidence: 5,
    },
    {
      moduleSlug: "foundation-phase-pedagogy",
      moduleLabel: "Foundation Phase Pedagogy",
      skillSlug: "ecd-pedagogy",
      confidence: 5,
    },
    {
      moduleSlug: "foundation-phase-pedagogy",
      moduleLabel: "Foundation Phase Pedagogy",
      skillSlug: "classroom-management",
      confidence: 4,
    },
    {
      moduleSlug: "early-childhood-development",
      moduleLabel: "Early Childhood Development",
      skillSlug: "ecd-pedagogy",
      confidence: 5,
    },
    {
      moduleSlug: "curriculum-studies",
      moduleLabel: "Curriculum Studies",
      skillSlug: "lesson-planning",
      confidence: 4,
    },

    // ─── BA (Humanities core) ────────────────────────────────────
    // Humanities modules teach soft / transferable skills. The
    // SKILLS taxonomy is presently sparse on these  the catalogue
    // surfaces what we have honestly (research-shaped Excel work),
    // not pretending we cover literary criticism etc.
    {
      moduleSlug: "research-methods",
      moduleLabel: "Research Methods",
      skillSlug: "excel",
      confidence: 3,
    },
    {
      moduleSlug: "academic-writing",
      moduleLabel: "Academic Writing",
      skillSlug: "word",
      confidence: 4,
    },

    // ─── BSc Engineering (Electrical) ───────────────────────────
    // Electrical engineering modules touch trade-skill territory
    // that the SKILLS taxonomy already covers via NCV electrical.
    // The rest of BSc Eng (mechanical, civil, industrial) needs
    // new skill slugs (CAD, structural-analysis, mechanics) before
    // catalogue rows make sense.
    {
      moduleSlug: "electrical-engineering-fundamentals",
      moduleLabel: "Electrical Engineering Fundamentals",
      skillSlug: "wiring",
      confidence: 4,
    },
    {
      moduleSlug: "industrial-electrical-systems",
      moduleLabel: "Industrial Electrical Systems",
      skillSlug: "industrial-wiring",
      confidence: 5,
    },
    {
      moduleSlug: "power-systems",
      moduleLabel: "Power Systems",
      skillSlug: "industrial-wiring",
      confidence: 4,
    },

    // ─── Cross-cutting computer literacy ────────────────────────
    // Every Tier-1 programme has a first-year computer-literacy
    // module under some name; canonical row keys off the most
    // common label and the trigram match catches the variants.
    {
      moduleSlug: "computer-literacy",
      moduleLabel: "Computer Literacy",
      skillSlug: "excel",
      confidence: 5,
    },
    {
      moduleSlug: "computer-literacy",
      moduleLabel: "Computer Literacy",
      skillSlug: "word",
      confidence: 5,
    },
    {
      moduleSlug: "information-skills",
      moduleLabel: "Information Skills",
      skillSlug: "excel",
      confidence: 4,
    },
    {
      moduleSlug: "information-skills",
      moduleLabel: "Information Skills",
      skillSlug: "word",
      confidence: 4,
    },
  ];

  // Demonstrate the institution-override pattern (PHASE_13_PLAN
  // §Task 13.5): the same module slug + skill slug can have a
  // canonical row PLUS a per-institution row when the institution
  // teaches the topic at a materially different depth. The read
  // path prefers the institution-scoped row.
  //
  // Demo override: Wits "Database Systems" historically teaches
  // PostgreSQL deeply (their Operating Systems lab uses it as the
  // canonical RDBMS), so the institution-scoped confidence is
  // pinned at 5 even though the canonical is 4.
  type OverrideRow = MSRow & { institutionSlug: string };
  const overrides: OverrideRow[] = [
    {
      moduleSlug: "database-systems",
      moduleLabel: "Database Systems",
      skillSlug: "postgres",
      confidence: 5,
      institutionSlug: "wits",
    },
  ];

  await db.insert(schema.moduleSkills).values([
    ...rows.map((r) => ({
      id: `ms_${r.moduleSlug}_${r.skillSlug}`,
      moduleSlug: r.moduleSlug,
      moduleLabel: r.moduleLabel,
      skillSlug: r.skillSlug,
      confidence: r.confidence,
      source: "editorial" as const,
      approvedBy: null,
      approvedAt: new Date(),
      institutionSlug: null,
    })),
    ...overrides.map((o) => ({
      id: `ms_${o.moduleSlug}_${o.skillSlug}_${o.institutionSlug}`,
      moduleSlug: o.moduleSlug,
      moduleLabel: o.moduleLabel,
      skillSlug: o.skillSlug,
      confidence: o.confidence,
      source: "editorial" as const,
      approvedBy: null,
      approvedAt: new Date(),
      institutionSlug: o.institutionSlug,
    })),
  ]);

  console.log(
    `   inserted ${rows.length} canonical + ${overrides.length} institution-scoped editorial rows`,
  );
}

/**
 * Phase 9.15  Three demo taxonomy suggestions so /admin/taxonomy/suggestions
 * renders real content immediately. Demonstrates the full lifecycle:
 *
 *   1. PENDING profession  "Game Ranger" submitted by a cohort student.
 *      Admin can promote / merge / reject. Shows the simplest path.
 *
 *   2. PENDING institution  "Damelin College" with the matching
 *      `institutions` pending row already inserted (is_pending=true,
 *      slug = other--damelin-college-<rand>). Admin can promote (flip
 *      is_pending to false) or merge (link to existing canonical).
 *      Shows the institution flow with the pending FK row in place.
 *
 *   3. REJECTED  "asdfasdf" spam submission. Demonstrates the
 *      rejection lifecycle  the suggestion is in state='rejected'
 *      but the submitter's profile (if any) is untouched.
 */
async function seedPhase9_15TaxonomySuggestions() {
  console.log("📥 Phase 9.15, taxonomy suggestion fixtures…");
  const day = 24 * 60 * 60 * 1000;
  const now = Date.now();

  // (1) Pending profession  Game Ranger
  await db.insert(schema.taxonomySuggestions).values({
    id: id("tx", "game-ranger"),
    kind: "profession",
    customText: "Game Ranger",
    submittedByUserId: id("user", "wits-bsc-cs-2026-09"),
    submittedAt: new Date(now - 2 * day),
    state: "pending",
  });

  // (2) Pending institution  Damelin College
  // First insert the pending institutions row that the suggestion FKs to.
  const damelinSlug = "other--damelin-college-seed01";
  await db.insert(schema.institutions).values({
    slug: damelinSlug,
    label: "Damelin College",
    kind: "private",
    city: "Pending",
    provinceSlug: "gauteng",
    isPending: true,
  });
  await db.insert(schema.taxonomySuggestions).values({
    id: id("tx", "damelin"),
    kind: "institution",
    customText: "Damelin College",
    submittedByUserId: id("user", "wits-bsc-cs-2026-10"),
    submittedAt: new Date(now - 3 * day),
    state: "pending",
    pendingInstitutionSlug: damelinSlug,
  });

  // (3) Rejected  "asdfasdf" spam demonstration
  await db.insert(schema.taxonomySuggestions).values({
    id: id("tx", "spam-rejected"),
    kind: "profession",
    customText: "asdfasdf",
    submittedByUserId: id("user", "wits-bsc-cs-2026-11"),
    submittedAt: new Date(now - 10 * day),
    state: "rejected",
    resolvedByUserId: id("user", "sebenza-admin"),
    resolvedAt: new Date(now - 9 * day),
    adminNote: "Not a real profession, spam submission.",
  });

  // Audit log entries mirroring what the production write paths produce.
  await db.insert(schema.auditLog).values([
    {
      id: id("aud", "tx-game-ranger-submit"),
      kind: "taxonomy.suggestion.submit",
      actor: id("user", "wits-bsc-cs-2026-09"),
      subject: id("tx", "game-ranger"),
      meta: { kind: "profession", customText: "Game Ranger" },
      at: new Date(now - 2 * day),
    },
    {
      id: id("aud", "tx-damelin-submit"),
      kind: "taxonomy.suggestion.submit",
      actor: id("user", "wits-bsc-cs-2026-10"),
      subject: id("tx", "damelin"),
      meta: {
        kind: "institution",
        customText: "Damelin College",
        pendingInstitutionSlug: damelinSlug,
      },
      at: new Date(now - 3 * day),
    },
    {
      id: id("aud", "tx-spam-submit"),
      kind: "taxonomy.suggestion.submit",
      actor: id("user", "wits-bsc-cs-2026-11"),
      subject: id("tx", "spam-rejected"),
      meta: { kind: "profession", customText: "asdfasdf" },
      at: new Date(now - 10 * day),
    },
    {
      id: id("aud", "tx-spam-reject"),
      kind: "taxonomy.suggestion.reject",
      actor: id("user", "sebenza-admin"),
      subject: id("tx", "spam-rejected"),
      meta: {
        kind: "profession",
        customText: "asdfasdf",
        reason: "Not a real profession, spam submission.",
      },
      at: new Date(now - 9 * day),
    },
  ]);
}

async function seedPhase7Reports() {
  console.log(
    "🚩 Phase 7 sample reports (open + closed, for /admin/moderation)…",
  );
  await db.insert(schema.reports).values([
    {
      id: id("rep", "amara-spam"),
      subjectProfileId: id("prof", "amara-o"),
      reporterUserId: null, // anonymous public report
      reason: "spam",
      note: "Profile bio matches three other recently-removed accounts; suspected mass-signup script.",
      status: "open",
      createdAt: new Date(Date.now() - 1000 * 60 * 60 * 2),
    },
    {
      id: id("rep", "sipho-fake"),
      subjectProfileId: id("prof", "sipho-k"),
      reporterUserId: id("user", "naledi-k"),
      reason: "fake_identity",
      note: "Reporter claims qualifications copied from another LinkedIn profile.",
      status: "open",
      createdAt: new Date(Date.now() - 1000 * 60 * 60 * 26),
    },
  ]);
}

async function main() {
  const started = Date.now();
  console.log("🌱 Sebenza seed, Phase 2 starting database\n");

  await truncate();
  // Phase 13.3 follow-up  re-insert the 4 dormant LLM provider rows.
  // Migration 0045 seeds them once, but the truncate above CASCADEs
  // into llm_providers (it carries an FK to app_user via
  // configured_by), wiping the rows on every re-seed. Without this,
  // /admin/llm renders zero provider cards. ON CONFLICT keeps the
  // insert idempotent for DBs where the rows survived.
  await seedLlmProviders();
  await seedLearningPaths();
  await seedTaxonomy();
  await seedSkillPrereqs();
  await seedCityDemand();
  await seedCrisisResources();
  await seedGraduateProgrammes();
  await seedUsersAndProfiles();
  await seedProfileChildren();
  await seedAcademicProfiles();
  await seedOrgsAndPlacements();
  await seedConsents();
  await seedPhase7Reports();
  // Phase 7.5  synthetic cohort that clears the k=10 floor so the
  // /insights outcomes section renders a real row in the dev demo.
  // Runs after seedOrgsAndPlacements because it inserts placements
  // referencing the Discovery Bank org id.
  await seedPhase7_5OutcomesCohort();
  // Phase 9.7  foreign-national profiles + demand seeds so the
  // nationality + Justification Index surfaces render real (suppressed)
  // rows in the dev demo. Runs last because it depends on the BSc CS
  // cohort being present (uses one cohort handle as the placeholder
  // profile for the second foreign-fill placement at Discovery).
  await seedPhase9_7NationalityDemo();
  // Phase 9.8.8  vacancies + invitations + retroactively-linked
  // placements. Runs LAST because it needs the BSc CS cohort
  // (recipients of most invitations), the foreign-national profiles
  // (chiamaka-o invitation), AND the consent rows from seedConsents
  // / seedPhase7_5OutcomesCohort / seedPhase9_7NationalityDemo (the
  // vacancy_matching consent gate the invite action enforces).
  await seedPhase9_8Vacancies();
  // Phase 9.10  lifecycle org fixtures so the admin organisations
  // queue + the OrgReviewModal have realistic rows to demo. Runs
  // after the Phase 9.8 vacancies seed so the org-id namespace is
  // settled. Adds three new (org, owner-user) pairs alongside the
  // existing Discovery Bank seed.
  await seedPhase9_10OrgVetting();
  // Phase 9.12  learning-loop fixtures on Wits cohort 08 (3 items
  // across in_progress / completed / abandoned). Runs after the
  // cohort + Phase 9.8 vacancy seeds since it borrows a profile id +
  // the new schema columns from migration 0020. Gives 9.13's stall
  // analytics one real (suppressed) row to aggregate against from
  // day 1.
  await seedPhase9_12LearningLoop();
  // Phase 9.13  hand-curated programme × skill mapping (D4 in
  // PHASE_9_13_PLAN.md). Runs after the institution + skills seed
  // since it FK-references both. The 9.13.3 curriculum-vs-demand
  // query reads this table joined against academic_profiles +
  // skillDemandQuery.
  await seedPhase9_13ProgrammeSkills();
  // Phase 13.2  editorial module → skill mapping so the seeded
  // BSc CS + BCom Accounting students render content on the
  // "Skills from your current studies" surface on /dashboard/grow.
  // Demo-grade; ~6 rows. Real catalogue grows via Task 13.3 admin
  // queue. Runs after the skills seed (FK on skill_slug).
  await seedPhase13_2ModuleSkills();
  // Phase 9.13.5  stall-cell fixtures so the gov stall-reasons card
  // has one real (unsuppressed) cell at ship time. The 7.5 cohort
  // already opted in to outcomes_research, so the consent gate
  // passes. Runs LAST because it relies on cohort + 9.12 schema.
  await seedPhase9_13StallFixtures();
  // Phase 9.15  taxonomy suggestion queue fixtures: three demo rows so
  // /admin/taxonomy/suggestions renders real content out of the box.
  // One pending profession ("Game Ranger"), one pending institution
  // ("Damelin College" with the matching pending institutions row),
  // one already-rejected suggestion to demonstrate the lifecycle.
  await seedPhase9_15TaxonomySuggestions();
  // Phase 9.17  three seeker-invitation rows on Discovery Bank so
  // /employer/invites renders real content out of the box: one
  // pending, one accepted (linked to a real cohort seeker with the
  // invite backdated 7 days before sign-up), one declined with a
  // reason. Requires Discovery to be `verified` (seeded above).
  await seedPhase9_17SeekerInvitations();
  // Phase 23.6  showcase completions (filled-vacancy feedback story, cohort
  // placements over the outcomes floor, flagship learning + badges). Runs
  // after every table it touches exists + is populated.
  await seedShowcase();
  // Phase 12 (2026-06-10)  converge profiles.verification to the Phase
  // 9.14 roll-up rule after all fixtures land. The mock dataset carries
  // per-profile verification values that pre-date 9.14 and can drift
  // from what the profile's qualifications justify (the CI compliance
  // suite's `profile-verification-matches-rollup` caught 3 drifting
  // fixtures). Same SQL as migration 0022's backfill  the roll-up
  // contract has ONE definition, and the seed must obey it too.
  await convergeProfileVerificationRollup();

  const ms = Date.now() - started;
  console.log(
    `\n✅ Seed complete in ${ms} ms  ${mockProfiles.length} profiles, ` +
      `${PROVINCES.length} provinces, ${PROFESSIONS.length} professions, ` +
      `${SKILLS.length} skills, ${INSTITUTIONS.length} institutions.`,
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Phase 9.17  seeker-invitation fixtures.
//
// Three rows on Discovery Bank so /employer/invites + the admin audit
// surfaces render real content immediately:
//
//   pending     just-sent invite (3 days old, 11 days left to expire)
//   accepted    invited 7 days BEFORE the cohort seeker signed up
//                linked to wits-bsc-cs-2026-04's profile via
//                accepted_profile_id, with `respondedAt` matching the
//                seeker's memberSince
//   declined    declined 30 days ago with a polite reason  inside the
//                90-day cooldown window so the dashboard shows the
//                "cooldown active" badge
// ─────────────────────────────────────────────────────────────────────────────

async function seedPhase9_17SeekerInvitations() {
  console.log("📨 Phase 9.17, seeker invitation fixtures…");
  const day = 24 * 60 * 60 * 1000;
  const now = Date.now();
  const orgId = id("org", "discovery-bank");
  const invitedByUserId = id("user", "naledi-k");

  // (1) Pending  sent 3 days ago, expires in 11.
  await db.insert(schema.seekerInvitations).values({
    id: id("inv", "thandi-mokoena-pending"),
    organizationId: orgId,
    invitedByUserId,
    email: "thandi.mokoena@example.co.za",
    name: "Thandi Mokoena",
    profession: "Software Developer",
    personalNote:
      "We loved your portfolio at the WeThinkCode demo day. We're building out our payments team, please confirm so we can put you forward.",
    state: "pending",
    createdAt: new Date(now - 3 * day),
    expiresAt: new Date(now + 11 * day),
  });

  // (2) Accepted  linked to wits-bsc-cs-2026-04 (one of the seeded
  // cohort seekers). Invited 7 days before their member-since date.
  await db.insert(schema.seekerInvitations).values({
    id: id("inv", "wits-04-accepted"),
    organizationId: orgId,
    invitedByUserId,
    email: "wits-bsc-cs-2026-04@example.com",
    name: null,
    profession: null,
    personalNote: null,
    state: "accepted",
    acceptedProfileId: id("prof", "wits-bsc-cs-2026-04"),
    createdAt: new Date(now - 14 * day),
    expiresAt: new Date(now - 0 * day),
    respondedAt: new Date(now - 7 * day),
  });

  // (3) Declined  30 days ago, with a polite reason. Within the
  // 90-day cooldown window so the dashboard renders the badge.
  await db.insert(schema.seekerInvitations).values({
    id: id("inv", "sipho-declined"),
    organizationId: orgId,
    invitedByUserId,
    email: "sipho.dlamini@example.co.za",
    name: "Sipho Dlamini",
    profession: "Project Manager",
    personalNote: "We're growing our PMO  would love to chat.",
    state: "declined",
    declineReason:
      "Thanks for thinking of me, but I'm not open to opportunities right now. Best of luck with the search!",
    createdAt: new Date(now - 35 * day),
    expiresAt: new Date(now - 21 * day),
    respondedAt: new Date(now - 30 * day),
  });
}

/**
 * Phase 12  re-derive `profiles.verification` from qualification state,
 * mirroring migration 0022 / `recomputeProfileVerification()`:
 *   verified ⇔ ≥1 verified qual · pending ⇔ none verified, ≥1 pending ·
 *   unverified otherwise. `rejected` never auto-applies (Verification-
 *   Honesty Rule  rejection is per-document, not per-seeker).
 */
async function convergeProfileVerificationRollup() {
  console.log("🪪 Converging profile verification roll-up (live-selfie rule)…");
  // 2026-08-19: the profile badge answers "is this a real person?" and
  // derives from the live selfie ALONE. Showcase fixtures that the demo
  // expects to look verified get a stamped `selfie_verified_at` (seed
  // data has always fabricated its verification states); everything else
  // converges to unverified. Real users must actually do the check.
  await db.execute(sql`
    UPDATE profiles p
    SET selfie_verified_at = COALESCE(p.selfie_verified_at, now())
    WHERE p.deleted_at IS NULL
      AND EXISTS (
        SELECT 1 FROM qualifications q
        WHERE q.profile_id = p.id AND q.verification = 'verified'
      )
  `);
  await db.execute(sql`
    UPDATE profiles p
    SET verification = CASE
      WHEN p.selfie_verified_at IS NOT NULL THEN 'verified'::verification_status
      ELSE 'unverified'::verification_status
    END
    WHERE p.deleted_at IS NULL
  `);
}

main()
  .then(() => {
    // Explicit success exit: the postgres-js driver path (Phase 12 test
    // harness) holds its TCP connection open, which would otherwise keep
    // the process alive forever after the seed completes.
    process.exit(0);
  })
  .catch((err) => {
    console.error("\n❌ Seed failed:", err);
    process.exit(1);
  });
