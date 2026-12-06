/**
 * Phase 6  Career compass on real data.
 *
 * Replaces the Phase 1.5 `getCompassForHandle` (which returned a
 * MOCK_COMPASS constant for every user). This function reads the same
 * shape  `CompassSnapshot` from `lib/mock/growth.ts`  but composes it
 * from live DB queries so the page UI doesn't have to change.
 *
 * Inputs the seeker's profile + province; queries:
 *   1. Skills they DON'T have, ranked by recent search demand (last 90d)
 *      that hits the skill label as a free-text term  the "demand_high"
 *      reason chip.
 *   2. Skills common to higher-ranked profiles in the same profession +
 *      province  the "common_among_top_ranked" reason chip.
 *   3. Adjacent professions where the seeker's existing skill set
 *      overlaps ≥40%  the "adjacent_role" reason chip.
 *
 * Learning paths stay from the static SA-grounded catalog
 * (`lib/mock/growth.ts` LEARNING_PATHS)  Phase 7+ when an admin can
 * manage them is when that data moves to a DB table. For now the static
 * catalog is the right thing.
 */

import { DEFAULT_PROVE_IT } from "@/lib/blueprints/catalogue";
import "server-only";
import { canonicalProvinceLabel } from "@/lib/geo/canonical";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import {
  SKILLS,
  PROFESSIONS,
  PROVINCES,
  PROFESSION_SKILLS_MAP,
} from "@/lib/mock/taxonomy";
import {
  type CompassSnapshot,
  type SkillRecommendation,
  type AdjacentProfession,
  type LearningPath,
} from "@/lib/mock/growth";
// Phase 18 ("Living Learning Catalog"): the catalog now lives in the
// `learning_paths` table (admin-editable, seeker-rateable). `listAllLearningPaths`
// returns the same `LearningPath` shape in the same order the constant did, so
// `pickRelevantPaths` (a stable sort) renders identically.
import { listAllLearningPaths } from "@/db/queries/learning-paths";
import { listPrereqsForSkills } from "@/db/queries/skill-prereqs";
import { applyPrereqOrdering } from "@/lib/skills/prereq-graph";
import { getSetting } from "@/lib/admin/settings";
import {
  getBlueprintRows,
  getSkillLabels,
  professionSlugForLabel,
} from "@/db/queries/blueprints";
import {
  buildRouteMap,
  rankBlueprintGaps,
  type RouteMap,
} from "@/lib/blueprints/engine";
import type { PublicProfile, TaxonomyEntry } from "@/lib/mock/types";
import { DEMAND_WINDOW_DAYS, demandDetail } from "@/lib/seeker/demand-copy";

const MAX_RECOMMENDATIONS = 6;
/** Demand rows fetched before the relevance filter trims them. */
const DEMAND_CANDIDATES = 60;
const MAX_LEARNING_PATHS = 4;
const MAX_ADJACENT = 3;
const OVERLAP_THRESHOLD = 0.4;

function unwrap<T>(result: unknown): T[] {
  return (result as { rows: T[] }).rows;
}

interface DemandRow {
  skill_slug: string;
  skill_label: string;
  searches: number;
  matches: number;
}

interface PeerSkillRow {
  skill_slug: string;
  skill_label: string;
  /** How many profiles in the same profession+province carry this skill. */
  peers: number;
}

interface CityDemandRow {
  skill: string;
  searches: number;
  matches: number;
  gap: number;
}

export async function getCompassForProfile(
  profile: PublicProfile & { profileId?: string },
): Promise<CompassSnapshot> {
  const db = getDb();

  // ── 1. Live demand for skills the seeker doesn't have ────────────────────
  // 2026-08 (COMPASS_FUEL_PLAN A1/A2): demand is now a BLEND of three real
  // signals, weighted by intent strength:
  //   searches (90d, ILIKE label match)      × 1.0  freshest
  //   open vacancies requiring the skill     × 1.5  concrete intent
  //   placements via those vacancies (180d)  × 2.0  proven hiring
  // Vacancy/placement legs are scoped to the seeker's province (plus
  // remote/national vacancies) when there's enough local signal;
  // otherwise the whole country feeds them and the payload says so
  // (demandBasis: "national")  honest label over fabricated precision.
  const provinceSlugRows = unwrap<{ slug: string }>(
    await db.execute(sql`
      SELECT slug FROM provinces
      WHERE LOWER(label) = LOWER(${profile.province}) OR slug = LOWER(${profile.province})
      LIMIT 1
    `),
  );
  const provinceSlug = provinceSlugRows[0]?.slug ?? null;

  const MIN_LOCAL_SIGNALS = 5;
  const localSignalRows = unwrap<{ n: number }>(
    await db.execute(sql`
      SELECT (
        (SELECT COUNT(*)::int FROM vacancies v
          WHERE v.status = 'open'
            AND (v.province_slug = ${provinceSlug} OR v.province_slug IS NULL))
        +
        (SELECT COUNT(*)::int FROM placements p
          JOIN vacancies v ON v.id = p.vacancy_id
          WHERE p.hired_at >= now() - interval '180 days'
            AND v.province_slug = ${provinceSlug})
      ) AS n
    `),
  );
  const demandBasis: "local" | "national" =
    provinceSlug && (localSignalRows[0]?.n ?? 0) >= MIN_LOCAL_SIGNALS
      ? "local"
      : "national";
  const scopeProvince = demandBasis === "local";

  const demandRows = unwrap<DemandRow>(
    await db.execute(sql`
      WITH recent_searches AS (
        SELECT LOWER(terms) AS term, COUNT(*)::int AS hits
        FROM search_events
        WHERE terms IS NOT NULL
          AND length(terms) >= 2
          -- 2026-08-19: crawler-fetched URL-template junk.
          AND terms !~ '[{}\<>]'
          -- 2026-12-06: only searches run by a verified employer are
          -- employer demand. The search box is public, and most of what
          -- it records is visitors and job seekers looking for work.
          AND actor_org_id IS NOT NULL
          AND at >= now() - (${DEMAND_WINDOW_DAYS} || ' days')::interval
        GROUP BY LOWER(terms)
      ),
      open_vacancy_skills AS (
        SELECT skill, COUNT(*)::int AS n
        FROM vacancies v, unnest(v.skill_slugs) AS skill
        WHERE v.status = 'open'
          AND (
            ${scopeProvince} = false
            OR v.province_slug = ${provinceSlug}
            OR v.province_slug IS NULL
          )
        GROUP BY skill
      ),
      placement_skills AS (
        SELECT skill, COUNT(*)::int AS n
        FROM placements p
        JOIN vacancies v ON v.id = p.vacancy_id, unnest(v.skill_slugs) AS skill
        WHERE p.hired_at >= now() - interval '180 days'
          AND (${scopeProvince} = false OR v.province_slug = ${provinceSlug})
        GROUP BY skill
      ),
      skill_match AS (
        SELECT
          s.slug   AS skill_slug,
          s.label  AS skill_label,
          COALESCE(SUM(rs.hits), 0)::int AS search_hits,
          COALESCE(MAX(ov.n), 0)::int AS vacancy_hits,
          COALESCE(MAX(pl.n), 0)::int AS placement_hits,
          (SELECT COUNT(*)::int FROM profile_skills ps WHERE ps.skill_slug = s.slug) AS matches
        FROM skills s
        LEFT JOIN recent_searches rs ON rs.term LIKE '%' || LOWER(s.label) || '%'
        LEFT JOIN open_vacancy_skills ov ON ov.skill = s.slug
        LEFT JOIN placement_skills pl ON pl.skill = s.slug
        WHERE s.slug NOT IN (
          SELECT skill_slug FROM profile_skills
          WHERE profile_id = (SELECT id FROM profiles WHERE handle = ${profile.handle} LIMIT 1)
        )
        GROUP BY s.slug, s.label
      )
      SELECT
        skill_slug,
        skill_label,
        -- The payload's "searches" is the blended demand-signal count,
        -- rounded; the UI copy says "demand signals" (not "searches").
        ROUND(search_hits * 1.0 + vacancy_hits * 1.5 + placement_hits * 2.0)::int AS searches,
        matches
      FROM skill_match
      WHERE (search_hits + vacancy_hits + placement_hits) > 0
      ORDER BY (search_hits * 1.0 + vacancy_hits * 1.5 + placement_hits * 2.0) DESC, matches ASC
      LIMIT ${DEMAND_CANDIDATES}
    `),
  );

  // ── 1b. Relevance (2026-12-06) ───────────────────────────────────────────
  // The demand list above is the platform's hottest skills for EVERYONE.
  // Unfiltered, a cashier with an empty profile was told to learn UI
  // design, TypeScript and Node.js. A demand skill is recommended only
  // when it plausibly belongs to this seeker's work:
  //   - it is in the role blueprint for their profession (read whatever
  //     the blueprint FLAG says: the flag gates the route UI, not this);
  //   - it is in the profession's suggested-skills map;
  //   - a vacancy for their profession has asked for it;
  //   - someone else in the same profession already lists it; or
  //   - it is a transferable "professional" skill (communication,
  //     customer service, Excel), useful in any role.
  const relevanceSlug = await professionSlugForLabel(profile.profession);
  const relevant = new Set<string>();
  if (relevanceSlug) {
    const { rows: bp } = await getBlueprintRows(relevanceSlug);
    for (const r of bp) relevant.add(r.skillSlug);
    for (const slug of PROFESSION_SKILLS_MAP[relevanceSlug] ?? []) {
      relevant.add(slug);
    }
    // What employers have actually asked for on vacancies for this very
    // profession is the strongest relevance signal there is.
    const vacancySkillRows = unwrap<{ skill: string }>(
      await db.execute(sql`
        SELECT DISTINCT skill
        FROM vacancies v, unnest(v.skill_slugs) AS skill
        WHERE v.profession_slug = ${relevanceSlug}
      `),
    );
    for (const r of vacancySkillRows) relevant.add(r.skill);
  }
  const liveSkillRows = unwrap<{
    slug: string;
    label: string;
    category: string | null;
  }>(await db.execute(sql`SELECT slug, label, category FROM skills`));
  for (const r of liveSkillRows) {
    if (r.category === "professional") relevant.add(r.slug);
  }
  const sameProfessionRows = unwrap<{ skill_slug: string }>(
    await db.execute(sql`
      SELECT DISTINCT ps.skill_slug
      FROM profile_skills ps
      JOIN profiles p ON p.id = ps.profile_id
      WHERE p.deleted_at IS NULL
        AND p.handle <> ${profile.handle}
        AND LOWER(p.profession) = LOWER(${profile.profession})
    `),
  );
  for (const r of sameProfessionRows) relevant.add(r.skill_slug);
  const relevantDemandRows = demandRows.filter((r) =>
    relevant.has(r.skill_slug),
  );

  // ── 2. Skills common among "top-ranked" peers (same profession + province)
  // Bootstrap heuristic: peers with `completeness >= 70` are "top-ranked".
  // Once Phase 6 introduces a real rank score this can become a percentile.
  const peerSkillRows = unwrap<PeerSkillRow>(
    await db.execute(sql`
      WITH peer_profiles AS (
        SELECT id
        FROM profiles
        WHERE deleted_at IS NULL
          AND handle <> ${profile.handle}
          AND LOWER(profession) = LOWER(${profile.profession})
          AND LOWER(province) = LOWER(${profile.province})
          AND completeness >= 70
      )
      SELECT
        s.slug  AS skill_slug,
        s.label AS skill_label,
        COUNT(*)::int AS peers
      FROM profile_skills ps
      JOIN skills s ON s.slug = ps.skill_slug
      WHERE ps.profile_id IN (SELECT id FROM peer_profiles)
        AND ps.skill_slug NOT IN (
          SELECT skill_slug FROM profile_skills
          WHERE profile_id = (SELECT id FROM profiles WHERE handle = ${profile.handle} LIMIT 1)
        )
      GROUP BY s.slug, s.label
      ORDER BY peers DESC
      LIMIT ${MAX_RECOMMENDATIONS}
    `),
  );

  // ── 3. City-level demand table (skills-gap by province for the rail) ─────
  const cityDemandRows = unwrap<CityDemandRow>(
    await db.execute(sql`
      WITH local_searches AS (
        SELECT LOWER(terms) AS term, COUNT(*)::int AS hits
        FROM search_events
        WHERE terms IS NOT NULL AND length(terms) >= 2
          -- 2026-08-19: suppress crawler-fetched URL-template junk
          -- (the {search_term_string} placeholder) already in the table.
          AND terms !~ '[{}\\<>]'
          -- 2026-12-06: the heading says "employers" and "your province",
          -- so the rows must be both. Before this the searches were
          -- everyone's, nationwide, set against LOCAL supply.
          AND actor_org_id IS NOT NULL
          AND at >= now() - (${DEMAND_WINDOW_DAYS} || ' days')::interval
          AND (
            LOWER(COALESCE(filters->>'province', '')) = LOWER(${profile.province})
            OR LOWER(COALESCE(filters->>'province', '')) = ${provinceSlug ?? ""}
          )
        GROUP BY LOWER(terms)
      ),
      local_supply AS (
        SELECT LOWER(profession) AS profession, COUNT(*)::int AS matches
        FROM profiles
        WHERE deleted_at IS NULL
          AND LOWER(province) = LOWER(${profile.province})
        GROUP BY LOWER(profession)
      )
      SELECT
        COALESCE(s.profession, x.term) AS skill,
        COALESCE(x.hits, 0) AS searches,
        COALESCE(s.matches, 0) AS matches,
        COALESCE(x.hits, 0) - COALESCE(s.matches, 0) AS gap
      FROM local_supply s
      FULL OUTER JOIN local_searches x ON x.term = s.profession
      ORDER BY gap DESC, searches DESC
      LIMIT 6
    `),
  );

  // ── 4. Compose recommendations (dedupe across demand + peer signals) ─────
  const seen = new Set<string>();
  const recommendations: SkillRecommendation[] = [];

  for (const row of relevantDemandRows) {
    if (
      seen.has(row.skill_slug) ||
      recommendations.length >= MAX_RECOMMENDATIONS
    )
      break;
    seen.add(row.skill_slug);
    recommendations.push({
      skill: { slug: row.skill_slug, label: row.skill_label },
      reason: "demand_high",
      detail: demandDetail(row.searches, row.matches),
      detailParts: [
        {
          key: "demand",
          values: {
            searches: row.searches,
            matches: row.matches,
            days: DEMAND_WINDOW_DAYS,
          },
        },
      ],
      demandSignal: { searches: row.searches, matches: row.matches },
    });
  }

  for (const row of peerSkillRows) {
    if (
      seen.has(row.skill_slug) ||
      recommendations.length >= MAX_RECOMMENDATIONS
    )
      break;
    seen.add(row.skill_slug);
    recommendations.push({
      skill: { slug: row.skill_slug, label: row.skill_label },
      reason: "common_among_top_ranked",
      detail:
        row.peers === 1
          ? "1 peer in your profession and province carries this; you don't yet."
          : `${row.peers} peers in your profession and province carry this; you don't yet.`,
      detailParts: [{ key: "peers", values: { count: row.peers } }],
    });
  }

  // Phase 23.3  the {current: 0, projected: 0} placeholder that used to be
  // set here leaked a "#0 → #0" card to seekers. rankIfLearned is now set ONLY
  // by the grow page with the REAL boost-1 `rankInPoolQuery` projection; when
  // no real rank exists it stays absent and the card doesn't render.

  // ── 4b. Role blueprint (docs/ROLE_BLUEPRINTS_PLAN.md, flag-gated) ────────
  // The third source: what the role's skill set looks like. Core gaps go to
  // the FRONT of the list (an employer assumes them), expected and next-level
  // gaps fill the remaining slots after the demand + peer signals above.
  let routeMap: RouteMap | null = null;
  const blueprintsOn = await getSetting<boolean>(
    "feature_flag_role_blueprints",
  );
  if (blueprintsOn) {
    const professionSlug = await professionSlugForLabel(profile.profession);
    if (professionSlug) {
      const { rows: blueprintRows } = await getBlueprintRows(professionSlug);
      if (blueprintRows.length > 0) {
        const ownedRes = await db.execute(sql`
          SELECT ps.skill_slug FROM profile_skills ps
          JOIN profiles p ON p.id = ps.profile_id
          WHERE p.handle = ${profile.handle}
        `);
        const ownedSlugs = new Set(
          unwrap<{ skill_slug: string }>(ownedRes).map((r) => r.skill_slug),
        );
        const needed = [...new Set(blueprintRows.map((r) => r.skillSlug))];
        const labelBySlug = await getSkillLabels(needed);
        const demandBySlug = new Map(
          demandRows.map((r) => [
            r.skill_slug,
            { searches: r.searches, matches: r.matches },
          ]),
        );
        // Skills the taxonomy no longer has cannot be recommended honestly.
        // An admin's own "prove it" line wins; otherwise the shared
        // per-skill default, so a DB-backed blueprint is never blank.
        const usable = blueprintRows
          .filter((r) => labelBySlug.has(r.skillSlug))
          .map((r) => ({
            ...r,
            proveIt: r.proveIt ?? DEFAULT_PROVE_IT[r.skillSlug] ?? null,
          }));
        const engineInput = {
          rows: usable,
          ownedSlugs,
          labelBySlug,
          demandBySlug,
          professionLabel: profile.profession,
        };
        routeMap = buildRouteMap(engineInput);
        const gaps = rankBlueprintGaps(engineInput, MAX_RECOMMENDATIONS);
        const toRec = (g: (typeof gaps)[number]): SkillRecommendation => ({
          skill: { slug: g.slug, label: g.label },
          reason: g.reason,
          detail: g.detail,
          detailParts: g.detailParts,
          demandSignal: g.demand ?? undefined,
          track: g.track,
          proveIt: g.proveIt,
        });
        const coreGaps = gaps.filter(
          (g) => g.tier === "core" && !seen.has(g.slug),
        );
        for (const g of coreGaps) {
          seen.add(g.slug);
          recommendations.unshift(toRec(g));
        }
        for (const g of gaps.filter((g) => g.tier !== "core")) {
          if (seen.has(g.slug) || recommendations.length >= MAX_RECOMMENDATIONS)
            continue;
          seen.add(g.slug);
          recommendations.push(toRec(g));
        }
        if (recommendations.length > MAX_RECOMMENDATIONS) {
          recommendations.length = MAX_RECOMMENDATIONS;
        }
      }
    }
  }

  // ── 5. Adjacent professions (skill-overlap heuristic) ────────────────────
  const adjacentProfessions = await loadAdjacentProfessions(
    db,
    profile.handle,
    profile.profession,
  );

  // ── 5b. Prerequisite sequencing (Phase 20.1, flag-gated) ─────────────────
  // Re-order recommendations so a recommended prerequisite never sits below the
  // skill it unlocks, and annotate each with the prereqs the seeker still lacks
  // (the "Requires: X" pill). Pure re-rank  the demand math above is untouched.
  let orderedRecommendations: SkillRecommendation[] = recommendations;
  const prereqsEnabled = await getSetting<boolean>(
    "feature_flag_skill_prereqs",
  );
  if (prereqsEnabled && recommendations.length > 0) {
    const edges = await listPrereqsForSkills(
      recommendations.map((r) => r.skill.slug),
    );
    if (edges.length > 0) {
      const ownedResult = await db.execute(sql`
        SELECT skill_slug FROM profile_skills
        WHERE profile_id = (SELECT id FROM profiles WHERE handle = ${profile.handle} LIMIT 1)
      `);
      const ownedSlugs = new Set(
        (ownedResult as unknown as { rows: { skill_slug: string }[] }).rows.map(
          (r) => r.skill_slug,
        ),
      );
      const labelBySlug = new Map(SKILLS.map((s) => [s.slug, s.label]));
      orderedRecommendations = applyPrereqOrdering(
        recommendations,
        edges,
        ownedSlugs,
        labelBySlug,
      );
    }
  }

  // ── 6. Compose snapshot ─────────────────────────────────────────────────
  const learningPaths: LearningPath[] = pickRelevantPaths(
    await listAllLearningPaths(),
    orderedRecommendations.map((r) => r.skill.slug),
    new Map(liveSkillRows.map((r) => [r.slug, r.label.toLowerCase()])),
  );

  // Rows with no employer search are just a list of who lives here,
  // not demand: drop them, and the page hides the section when empty.
  const cityDemand = cityDemandRows
    .filter((r) => r.searches > 0)
    .map((r) => ({
      skill: titleCase(r.skill),
      searches: r.searches,
      matches: r.matches,
      gap: Math.max(0, r.gap),
    }));

  return {
    headline: {
      currentRank: 0,
      projectedRank: 0,
      poolLabel: `${profile.profession} · ${canonicalProvinceLabel(profile.province) ?? profile.province}`,
      skillsNeeded: Math.min(
        recommendations.length,
        Math.max(1, 5 - profile.topSkills.length),
      ),
    },
    recommendations: orderedRecommendations,
    routeMap,
    learningPaths,
    adjacentProfessions,
    cityDemand,
    demandBasis,
  };
}

// ─────────────────────────────────────────────────────────────────────────────

async function loadAdjacentProfessions(
  db: ReturnType<typeof getDb>,
  handle: string,
  ownProfession: string,
): Promise<AdjacentProfession[]> {
  // For each OTHER profession, compute the % of THEIR skills that the
  // seeker already has. ≥40% overlap = a reachable adjacent role.
  const overlapRows = unwrap<{
    profession: string;
    common: number;
    profession_total: number;
  }>(
    await db.execute(sql`
      WITH my_skills AS (
        SELECT skill_slug
        FROM profile_skills
        WHERE profile_id = (SELECT id FROM profiles WHERE handle = ${handle} LIMIT 1)
      ),
      per_profession AS (
        SELECT
          p.profession,
          ps.skill_slug,
          COUNT(*) OVER (PARTITION BY p.profession, ps.skill_slug) AS skill_freq
        FROM profiles p
        JOIN profile_skills ps ON ps.profile_id = p.id
        WHERE p.deleted_at IS NULL
          AND LOWER(p.profession) <> LOWER(${ownProfession})
      ),
      profession_skills AS (
        SELECT
          profession,
          ARRAY_AGG(DISTINCT skill_slug) AS skills,
          COUNT(DISTINCT skill_slug)::int AS profession_total
        FROM per_profession
        GROUP BY profession
      )
      SELECT
        profession,
        (SELECT COUNT(*)::int FROM my_skills ms WHERE ms.skill_slug = ANY(ps.skills)) AS common,
        profession_total
      FROM profession_skills ps
      WHERE profession_total > 0
      ORDER BY common DESC
      LIMIT ${MAX_ADJACENT}
    `),
  );

  const slugByLabel = new Map(PROFESSIONS.map((p) => [p.label, p.slug]));
  const skillLabelBySlug = new Map(SKILLS.map((s) => [s.slug, s.label]));

  // We need the "missing skills" list per profession  one extra query for
  // each row, but capped at MAX_ADJACENT so it's tiny.
  const out: AdjacentProfession[] = [];
  for (const row of overlapRows) {
    if (row.profession_total === 0) continue;
    // No shared skill = not adjacent. The old "keep at least one" rule
    // showed a chef "Accountant, 0% overlap, 1 skill away" (2026-12-06).
    if (row.common === 0) continue;
    const overlap = row.common / row.profession_total;
    if (overlap < OVERLAP_THRESHOLD && out.length >= 1) continue; // keep at least 1 even if below threshold

    const missingRows = unwrap<{ skill_slug: string }>(
      await db.execute(sql`
        WITH my_skills AS (
          SELECT skill_slug
          FROM profile_skills
          WHERE profile_id = (SELECT id FROM profiles WHERE handle = ${handle} LIMIT 1)
        )
        SELECT DISTINCT ps.skill_slug
        FROM profile_skills ps
        JOIN profiles p ON p.id = ps.profile_id
        WHERE LOWER(p.profession) = LOWER(${row.profession})
          AND ps.skill_slug NOT IN (SELECT skill_slug FROM my_skills)
        LIMIT 5
      `),
    );
    const missingSkills = missingRows
      .map((r) => skillLabelBySlug.get(r.skill_slug) ?? r.skill_slug)
      .slice(0, 4);

    out.push({
      profession: {
        slug: slugByLabel.get(row.profession) ?? row.profession.toLowerCase(),
        label: row.profession,
      },
      overlap,
      missingSkills,
      demandHint:
        missingSkills.length > 0
          ? `${missingSkills.length} skill${missingSkills.length === 1 ? "" : "s"} away from this role on Sebenza.`
          : undefined,
    });
  }
  return out;
}

// Pick the learning paths that unlock the highest-priority skill gaps.
function pickRelevantPaths(
  catalog: LearningPath[],
  prioritySkillSlugs: string[],
  /** LIVE taxonomy labels (lower-cased) by slug, never the mock constant. */
  skillLabelBySlug: Map<string, string>,
): LearningPath[] {
  const priorityLabels = new Set(
    prioritySkillSlugs
      .map((s) => skillLabelBySlug.get(s))
      .filter((l): l is string => !!l),
  );

  // A path earns its place only if it teaches at least one skill this
  // seeker is being pointed at. Before 2026-12-06 the list was padded
  // with the top of the catalogue, so a cashier was offered a Cloud
  // Engineer learnership and the Kubernetes docs.
  return catalog
    .map((p) => ({
      path: p,
      score: p.unlocksSkills.filter((s) => priorityLabels.has(s.toLowerCase()))
        .length,
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.path)
    .slice(0, MAX_LEARNING_PATHS);
}

function titleCase(s: string): string {
  return s
    .split(/\s+/)
    .map((w) => (w.length === 0 ? w : w[0]!.toUpperCase() + w.slice(1)))
    .join(" ");
}

// ─────────────────────────────────────────────────────────────────────────────
// Phase 16.1  "Demand near you".
//
// The honest, reverse-matching answer to "work near me": how much EMPLOYER
// demand there is for the seeker's profession in their province (and across
// SA, for the remote line). Reads the SAME `search_events` table + the SAME
// 90-day window the compass demand engine above uses (D5: reuse the engine,
// don't build a parallel one). This is demand-side activity (employer
// searches), never a seeker cohort  so there is no k-anonymity exposure;
// it stays PROVINCE-level by default (D2), never a cross-seeker city
// aggregate.
// ─────────────────────────────────────────────────────────────────────────────

export interface NearYouDemand {
  /** Province label, echoed for the card copy. */
  province: string;
  /** Window the counts cover (days). */
  windowDays: number;
  /** Employer searches for this profession scoped to the seeker's province. */
  localSearches: number;
  /** Employer searches for this profession across all of SA (superset). */
  nationalSearches: number;
}

export async function getNearYouDemand(
  profession: string,
  provinceLabel: string,
): Promise<NearYouDemand> {
  const db = getDb();
  // `search_events.filters->>'province'` is the slug the /search page wrote
  // (e.g. "western-cape"); convert the profile's province LABEL to match.
  const provinceSlug =
    PROVINCES.find(
      (p) => p.label.toLowerCase() === provinceLabel.trim().toLowerCase(),
    )?.slug ?? provinceLabel.trim().toLowerCase().replace(/\s+/g, "-");

  const rows = unwrap<{ local: number; national: number }>(
    await db.execute(sql`
      SELECT
        COUNT(*) FILTER (WHERE filters->>'province' = ${provinceSlug})::int AS local,
        COUNT(*)::int AS national
      FROM search_events
      WHERE at >= now() - (${DEMAND_WINDOW_DAYS} || ' days')::interval
        -- 2026-12-06: only a verified employer's search is employer demand.
        AND actor_org_id IS NOT NULL
        AND (
          LOWER(COALESCE(terms, '')) LIKE '%' || LOWER(${profession}) || '%'
          OR LOWER(COALESCE(filters->>'query', '')) LIKE '%' || LOWER(${profession}) || '%'
          OR LOWER(COALESCE(filters->>'profession', '')) = LOWER(${profession})
        )
    `),
  );
  const r = rows[0] ?? { local: 0, national: 0 };
  return {
    province: provinceLabel,
    windowDays: DEMAND_WINDOW_DAYS,
    localSearches: r.local,
    nationalSearches: r.national,
  };
}

// Re-export the type so consumers don't import from two places.
export type { CompassSnapshot, TaxonomyEntry };
