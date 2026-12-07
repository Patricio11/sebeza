import type { ReactNode } from "react";
import { setRequestLocale, getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { DashboardMasthead } from "@/components/layout/DashboardMasthead";
import { getMyProfile } from "@/lib/profile/me";
import { CompassReadCard } from "@/components/feature/seeker/CompassReadCard";
import { RouteMap } from "@/components/feature/seeker/RouteMap";
import {
  CompassTabs,
  CompassTabJump,
} from "@/components/feature/seeker/compass/CompassTabs";
import {
  NextStepCard,
  StepRow,
  WeekGoal,
} from "@/components/feature/seeker/compass/NextStep";
import { ReadinessRing } from "@/components/feature/seeker/compass/ReadinessRing";
import {
  computeWeeklyProgress,
  stepsFromLearningItem,
} from "@/lib/seeker/weekly-progress";
import { getCompassForProfile } from "@/db/queries/career-compass";
import { rankInPoolQuery } from "@/db/queries/analytics";
import { SKILLS } from "@/lib/mock/taxonomy";
import { listMyLearningItems } from "@/lib/seeker/learning";
import { MyLearningSection } from "@/components/feature/seeker/learning/MyLearningSection";
import { UnlockedNextCard } from "@/components/feature/seeker/learning/UnlockedNextCard";
import { getUnlockedNextSkills } from "@/db/queries/skill-prereqs";
import { CityHotspotsCard } from "@/components/feature/seeker/CityHotspotsCard";
import { getCityDemandHotspots } from "@/db/queries/city-demand";
import { getSessionUser } from "@/lib/auth/guard";
import type { GrowthMomentum } from "@/components/feature/seeker/learning/GrowthMomentumCard";
import { getSetting } from "@/lib/admin/settings";
import { canonicalProvinceLabel } from "@/lib/geo/canonical";
import { OpenLearningPathButton } from "@/components/feature/seeker/learning/OpenLearningPathButton";
import { PathReviewControl } from "@/components/feature/seeker/learning/PathReviewControl";
import { AdjacentProfessionSwitch } from "@/components/feature/seeker/learning/AdjacentProfessionSwitch";
import { StudentLaneDiscoveryCallout } from "@/components/feature/seeker/learning/StudentLaneDiscoveryCallout";
import { RecommendedEmployersCard } from "@/components/feature/seeker/RecommendedEmployersCard";
import { GetWorkReadyCard } from "@/components/feature/seeker/GetWorkReadyCard";
import { topEmployersByProfessionProvince } from "@/db/queries/employer-leaderboard";
import { listMyFollows } from "@/lib/seeker/follows";
import {
  demandVsCurriculumQuery,
  moduleSkillsForStudent,
} from "@/db/queries/curriculum";
import { loadStudentProgressionTimeline } from "@/db/queries/student-progression";
import { ProgrammeVsMarketCard } from "@/components/feature/analytics/ProgrammeVsMarketCard";
import { StudentProgressionTimeline } from "@/components/feature/analytics/StudentProgressionTimeline";
import {
  PROVIDER_LABEL,
  COST_LABEL,
  type LearningCost,
  type LearningProviderKind,
  type LearningPath,
  type AdjacentProfession,
} from "@/lib/mock/growth";
import {
  PROGRAMME_KIND_LABEL,
  SECTOR_LABEL,
  APPLICATION_STATUS_LABEL,
  monthsUntil,
  type OpportunityProgramme,
  type ProgrammeElective,
  type GraduateDestination,
} from "@/lib/mock/academic";
// Phase 23.1  the student lane is now assembled from live data (programmes
// table + real confirmed placements + the real curriculum-vs-demand signal).
import { buildStudentSnapshot } from "@/db/queries/student-lane";
import {
  GraduationCap,
  Globe2,
  Briefcase,
  MapPin,
  Building2,
  Landmark,
  Target,
} from "lucide-react";
import { SebenzaStar } from "@/components/ui/SebenzaStar";
import { HelpLink } from "@/components/feature/help/HelpLink";

export default async function CareerCompassPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ missing?: string; tab?: string }>;
}) {
  const { locale } = await params;
  const { missing: missingParam, tab: tabParam } = await searchParams;
  setRequestLocale(locale);

  // Phase 9.11 ─ deep-link awareness. The vacancy-outcome notification
  // for not-selected candidates lands here with `?missing=slug,slug`.
  // We render a small banner that names the role's missing skills, and
  // recommendation rows whose skill matches one of the slugs get a
  // "Vacancy gap" highlight so the seeker's eye lands on the actionable
  // ones first.
  const missingSlugs = (missingParam ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 5);
  const missingSet = new Set(missingSlugs);
  const missingLabels = missingSlugs.map(
    (slug) => SKILLS.find((s) => s.slug === slug)?.label ?? slug,
  );

  const me = await getMyProfile();
  if (!me) redirect("/sign-in?next=/dashboard/grow");

  const t = await getTranslations("seekerDash.grow");
  const tStudent = await getTranslations("seekerDash.grow.student");
  // 2026-08-19  Coach's read rides the coach flag + its safety stack.
  const coachFlagOn = await getSetting<boolean>("feature_flag_seeker_ai_coach");
  // Phase 6: compass reads real demand from `search_events` × the
  // controlled skill taxonomy, weighted by freshness, scoped to the
  // seeker's province. Student snapshot still uses the curated mock
  // catalog of programmes (real SETA / SAQA partnership lands in Phase 8).
  //
  // Phase 6.5: real rank in (profession × province) pool replaces the
  // hardcoded `currentRank: 0` the mock compass returned. We splice the
  // live numbers into the compass headline so the existing UI
  // re-renders without a template change.
  // Phase 9.13  curriculum-vs-market card for student-lane viewers only.
  // We resolve the query input from `me.academic` (set when the seeker
  // captured an academic profile at signup or in the editor). For
  // non-students this stays null + the card isn't rendered.
  const curriculumPromise = me.academic
    ? demandVsCurriculumQuery({
        institutionSlug: me.academic.institutionSlug,
        programme: me.academic.programme,
      })
    : Promise.resolve(null);
  // Phase 13.2  module-level editorial-catalogue inferences. Runs
  // only for students who have declared current_modules / elective /
  // project_topic. Returns the canonical empty shape otherwise so
  // the card just skips its new section silently.
  const studentSkillsPromise = me.academic
    ? moduleSkillsForStudent(me.profileId)
    : Promise.resolve(null);
  // Phase 13.4  progression timeline composed from academic_profiles,
  // qualifications, employer-confirmed placements, completed learning
  // items, and self-declared milestones. Students only.
  const progressionPromise = me.academic
    ? loadStudentProgressionTimeline(me.profileId)
    : Promise.resolve(null);

  const [rawCompass, rank, myLearning, curriculum, studentSkills, progression] =
    await Promise.all([
      getCompassForProfile(me),
      rankInPoolQuery({
        handle: me.handle,
        profession: me.profession,
        province: me.province,
        projectedSkillBoost: 2,
      }),
      listMyLearningItems(),
      curriculumPromise,
      studentSkillsPromise,
      progressionPromise,
    ]);
  // Phase 9.12  D3 + Accept-button awareness. The compass needs to know:
  //  - which recommendations are already on the seeker's active learning
  //    list (so the Accept button renders as a quiet "On your list" pill)
  //  - which were recently abandoned for cost/access reasons (so D3 can
  //    surface a free alternative; for now we just tag the chip).
  const activeLearningSkills = new Set(
    myLearning
      .filter(
        (i) =>
          i.state === "interested" ||
          i.state === "accepted" ||
          i.state === "in_progress",
      )
      .map((i) => i.skillSlug),
  );
  const compass = rank
    ? {
        ...rawCompass,
        headline: {
          ...rawCompass.headline,
          currentRank: rank.rank,
          projectedRank: rank.projectedRank,
          poolLabel: rank.poolLabel,
        },
      }
    : rawCompass;
  // Phase 23.3  the top recommendation's rank payoff is REAL: the boost-1
  // projection from rankInPoolQuery (what learning ONE skill does). Absent
  // when the seeker has no pool rank  the card simply doesn't render.
  const oneSkillProjection = rank
    ? await rankInPoolQuery({
        handle: me.handle,
        profession: me.profession,
        province: me.province,
        projectedSkillBoost: 1,
      })
    : null;
  if (rank && oneSkillProjection && compass.recommendations.length > 0) {
    compass.recommendations[0]!.rankIfLearned = {
      current: rank.rank,
      projected: oneSkillProjection.projectedRank,
      poolLabel: rank.poolLabel,
    };
  }
  // Phase 23.1  live student snapshot (was the hardcoded mock). Sections with
  // no real data (destinations below the k-floor, no covered demand cells)
  // return empty arrays and the renderer hides them  never fabricated.
  const student = me.academic
    ? await buildStudentSnapshot({
        academic: me.academic,
        curriculum,
        recommendations: compass.recommendations,
      })
    : null;
  const nfmt = new Intl.NumberFormat(locale);

  // Phase 17 ("The Climb")  flag-gated learning progress + visible rank
  // payoff. Off = today's learning loop. When on, compute the growth momentum
  // (skills grown, in flight, current → projected rank) + a single-skill
  // projection for the per-row completion modal.
  const skillJourney = await getSetting<boolean>(
    "feature_flag_seeker_skill_journey",
  );
  // Phase 18.1 ("Living Learning Catalog")  gates the per-card path-review
  // control + the recommend roll-up. Off = today's path cards, unchanged.
  const livingCatalog = await getSetting<boolean>(
    "feature_flag_living_catalog",
  );
  // 2026-08-26  the Learning paths section ships dark (founder call);
  // the admin catalogue keeps growing behind the flag.
  const learningPathsOn = await getSetting<boolean>(
    "feature_flag_learning_paths",
  );
  // Phase 20.2 ("Unlocks next")  flag-gated. Skills the seeker can now tackle
  // because they already hold the prerequisite. Off → nothing computed/shown.
  const prereqsEnabled = await getSetting<boolean>(
    "feature_flag_skill_prereqs",
  );
  const unlockedNext = prereqsEnabled
    ? await getUnlockedNextSkills(me.profileId)
    : [];
  // Phase 21.2 ("Hyper-Local Demand")  the query self-gates (flag + top-5
  // metro + outcomes_research consent + k-anon floor); null → nothing renders,
  // silent fallback to the province rail above.
  const growSession = await getSessionUser();
  const cityDemand = growSession
    ? await getCityDemandHotspots({
        cityLabel: me.city,
        userId: growSession.id,
      })
    : null;
  let momentum: GrowthMomentum | null = null;
  let oneSkillRank: number | null = null;
  if (skillJourney) {
    const activeCount = myLearning.filter(
      (i) => i.state === "accepted" || i.state === "in_progress",
    ).length;
    const grownCount = myLearning.filter((i) => i.state === "completed").length;
    const climb =
      rank && activeCount > 0
        ? await rankInPoolQuery({
            handle: me.handle,
            profession: me.profession,
            province: me.province,
            projectedSkillBoost: activeCount,
          })
        : null;
    // Phase 23.3  reuse the boost-1 projection computed above (one query).
    oneSkillRank = rank
      ? (oneSkillProjection?.projectedRank ?? rank.rank)
      : null;
    momentum = {
      skillsGrown: grownCount,
      inProgress: activeCount,
      currentRank: rank?.rank ?? null,
      poolTotal: rank?.poolTotal ?? null,
      projectedRank: climb?.projectedRank ?? rank?.rank ?? null,
      poolLabel: rank?.poolLabel ?? null,
    };
  }

  // 2026-12-06: readiness replaces rank as the headline. With a pool of
  // one or two people "#1 of 1" means nothing; "you cover 2 of 3 core
  // skills" is true for everyone and tells them what to do. Rank comes
  // back as a secondary line once a pool is big enough to mean something.
  const MIN_RANK_POOL = 10;
  const poolTotal = rank?.poolTotal ?? 0;
  const rankMeaningful = !!rank && poolTotal >= MIN_RANK_POOL;
  const routeMap = compass.routeMap ?? null;
  const coreTotal = routeMap?.core.length ?? 0;
  const expectedTotal = routeMap?.expected.length ?? 0;
  const coreDone = !!routeMap && routeMap.coreCovered >= coreTotal;
  const expectedDone = !!routeMap && routeMap.expectedCovered >= expectedTotal;
  // The ring shows the level the seeker is working on right now.
  const ring = !routeMap
    ? null
    : !coreDone
      ? { covered: routeMap.coreCovered, total: coreTotal }
      : !expectedDone
        ? { covered: routeMap.expectedCovered, total: expectedTotal }
        : { covered: 1, total: 1 };
  const headline = !routeMap
    ? rankMeaningful
      ? t.rich(
          compass.headline.currentRank === 1 &&
            compass.headline.projectedRank === 1
            ? "headlineTop"
            : compass.headline.currentRank === compass.headline.projectedRank
              ? "headlineHold"
              : "headline",
          {
            n: compass.headline.skillsNeeded,
            from: compass.headline.currentRank,
            to: compass.headline.projectedRank,
            total: poolTotal,
          },
        )
      : t("ready.noRoute", {
          n: compass.recommendations.length,
          profession: me.profession,
        })
    : !coreDone
      ? t("ready.core", {
          covered: routeMap.coreCovered,
          total: coreTotal,
          profession: me.profession,
        })
      : !expectedDone
        ? t("ready.coreDone", {
            covered: routeMap.expectedCovered,
            total: expectedTotal,
            profession: me.profession,
          })
        : t("ready.allDone", { profession: me.profession });
  const headlineSub =
    rankMeaningful && rank
      ? t("ready.rank", {
          rank: rank.rank,
          total: poolTotal,
          pool: rank.poolLabel,
        })
      : routeMap
        ? t("ready.sub")
        : t("ready.subNoRoute");

  // Weekly goal + streak, from the seeker's own learning actions.
  const week = computeWeeklyProgress(
    myLearning.flatMap(stepsFromLearningItem),
    new Date(),
  );

  const recs = compass.recommendations;
  const nextRec = recs[0] ?? null;
  const afterThat = recs.slice(1, 4);
  // A reviewed course that teaches the next skill, when the catalogue has
  // one. Never an invented link: no match, no course.
  const nextPath =
    learningPathsOn && nextRec
      ? (compass.learningPaths.find((p) =>
          p.unlocksSkills.some(
            (s) => s.toLowerCase() === nextRec.skill.label.toLowerCase(),
          ),
        ) ?? null)
      : null;
  const TAB_IDS = ["next", "route", "learning", "opportunities"] as const;
  const initialTab = TAB_IDS.includes(tabParam as (typeof TAB_IDS)[number])
    ? (tabParam as string)
    : "next";

  const nextPanel = (
    <>
      {/* Vacancy-outcome deep link (Phase 9.11): restates the role's
          published gaps, never names or attributes the hired person. */}
      {missingLabels.length > 0 && (
        <section
          aria-label={t("step.vacancyGap")}
          className="mb-5 rounded-[var(--radius-md)] border-2 border-[color:var(--color-accent)] bg-[color:var(--color-accent-tint)] p-5"
        >
          <div className="flex items-center gap-2 text-[0.7rem] uppercase tracking-[0.22em] text-[color:var(--color-accent)]">
            <Target className="size-3.5" aria-hidden="true" />
            {t("step.vacancyGap")}
          </div>
          <p className="mt-2 font-display text-xl text-[color:var(--color-ink)]">
            {t("step.vacancyAsked", { skills: missingLabels.join(", ") })}
          </p>
        </section>
      )}

      {nextRec ? (
        <NextStepCard
          rec={nextRec}
          onList={activeLearningSkills.has(nextRec.skill.slug)}
          path={nextPath}
          coachOn={coachFlagOn}
          highlight={missingSet.has(nextRec.skill.slug)}
        />
      ) : (
        <p className="rounded-[var(--radius-md)] border border-dashed border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] p-6 text-sm text-[color:var(--color-ink-soft)]">
          {t("recommendationsEmpty")}
        </p>
      )}

      {afterThat.length > 0 && (
        <section aria-labelledby="after-h" className="mt-6">
          <h2
            id="after-h"
            className="mb-3 text-[0.72rem] uppercase tracking-[0.22em] text-[color:var(--color-ink-soft)]"
          >
            {t("step.then")}
          </h2>
          <ol className="grid gap-2">
            {afterThat.map((rec) => (
              <StepRow
                key={rec.skill.slug}
                rec={rec}
                onList={activeLearningSkills.has(rec.skill.slug)}
                highlight={missingSet.has(rec.skill.slug)}
              />
            ))}
          </ol>
          <CompassTabJump
            to="route"
            className="mt-4 inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-[color:var(--color-ink)] underline decoration-[color:var(--color-accent)] decoration-2 underline-offset-4"
          >
            {routeMap ? t("step.seeRoute") : t("step.seeAll")}
          </CompassTabJump>
        </section>
      )}

      {/* Coach's read (coach flag family; no free-text input). */}
      {coachFlagOn && (
        <div className="mt-6">
          <CompassReadCard />
        </div>
      )}
    </>
  );

  const routePanel = routeMap ? (
    <RouteMap
      data={routeMap}
      professionLabel={me.profession}
      activeLearningSlugs={activeLearningSkills}
    />
  ) : (
    <section aria-labelledby="rec-h">
      <h2 id="rec-h" className="font-display text-2xl md:text-3xl">
        {t("recommendationsTitle")}
      </h2>
      <p className="mb-5 mt-1.5 max-w-2xl text-sm text-[color:var(--color-ink-soft)]">
        {t("recommendationsSub")}
      </p>
      {recs.length === 0 ? (
        <p className="rounded-[var(--radius-md)] border border-dashed border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] p-6 text-sm text-[color:var(--color-ink-soft)]">
          {t("recommendationsEmpty")}
        </p>
      ) : (
        <ol className="grid gap-2">
          {recs.map((rec) => (
            <StepRow
              key={rec.skill.slug}
              rec={rec}
              onList={activeLearningSkills.has(rec.skill.slug)}
              highlight={missingSet.has(rec.skill.slug)}
            />
          ))}
        </ol>
      )}
    </section>
  );

  const learningPanel = (
    <div className="compass-stack">
      {/* Phase 20.2: "Unlocks next" nudge (flag-gated), above the loop. */}
      <UnlockedNextCard items={unlockedNext} />

      <MyLearningSection
        items={myLearning}
        locale={locale}
        skillJourney={skillJourney}
        momentum={momentum}
        poolLabel={rank?.poolLabel ?? null}
        currentRank={rank?.rank ?? null}
        projectedRank={oneSkillRank}
      />

      {/* Learning paths (flag-gated, dark by default). */}
      {learningPathsOn && compass.learningPaths.length > 0 && (
        <section aria-labelledby="paths-h" className="mt-10">
          <header className="mb-4 border-b-2 border-[color:var(--color-ink)] pb-2">
            <h2 id="paths-h" className="font-display text-2xl">
              {t("pathsTitle")}
            </h2>
          </header>
          <p className="mb-5 max-w-2xl text-sm text-[color:var(--color-ink-soft)]">
            {t("pathsSub")}
          </p>
          <ul className="grid gap-4 md:grid-cols-2">
            {compass.learningPaths.map((path, i) => (
              <LearningPathCard
                key={i}
                path={path}
                t={t}
                livingCatalog={livingCatalog}
              />
            ))}
          </ul>
        </section>
      )}

      {/* Phase 15.3: Get work-ready (compact), beside the learning loop. */}
      <div className="mt-8">
        <GetWorkReadyCard
          variant="compact"
          context={{
            hasPendingInvites: false,
            isStudent: !!me.academic,
            skillCount: me.topSkills.length,
          }}
        />
      </div>
    </div>
  );

  const opportunitiesPanel = (
    <div className="compass-stack">
      {/* Student lane (only when an academic record exists). */}
      {student && me.academic && (
        <StudentLane
          academic={me.academic}
          snapshot={student}
          locale={locale}
          nfmt={nfmt}
          t={tStudent}
        />
      )}
      {me.academic && curriculum && (
        <Fold title={tStudent("foldCurriculum")}>
          <ProgrammeVsMarketCard
            data={curriculum}
            locale={locale}
            moduleSkills={studentSkills ?? undefined}
          />
        </Fold>
      )}
      {me.academic && progression && (
        <Fold title={tStudent("foldJourney")}>
          <StudentProgressionTimeline
            timeline={progression}
            locale={locale}
            allowEdit={true}
          />
        </Fold>
      )}

      {/* Phase 11.4.5: recommended employers. Silent below the k floor. */}
      <RecommendedEmployersSection
        profession={me.profession}
        province={me.province}
      />

      {/* Adjacent professions: absent, not an empty box, until there are some. */}
      {compass.adjacentProfessions.length > 0 && (
        <section aria-labelledby="adj-h" className="mt-10">
          <h2 id="adj-h" className="font-display text-2xl">
            {t("adjacentTitle")}
          </h2>
          <p className="mb-5 mt-1.5 max-w-2xl text-sm text-[color:var(--color-ink-soft)]">
            {t("adjacentSub")}
          </p>
          <ul className="grid gap-4 md:grid-cols-3">
            {compass.adjacentProfessions.map((adj, i) => (
              <AdjacentProfessionCard
                key={i}
                adj={adj}
                t={t}
                currentProfession={me.profession}
              />
            ))}
          </ul>
        </section>
      )}

      {/* Province demand. Only verified-employer searches count, so the
          section is simply absent until there are some: an empty table
          under "what employers are searching for" told seekers nothing. */}
      {compass.cityDemand.length > 0 && (
        <section aria-labelledby="city-h" className="mt-10">
          <header className="mb-4 flex items-baseline justify-between border-b-2 border-[color:var(--color-ink)] pb-2">
            <h2 id="city-h" className="font-display text-2xl">
              {t("cityDemandTitle")}
            </h2>
            <span className="hidden text-[0.7rem] uppercase tracking-[0.22em] text-[color:var(--color-ink-soft)] md:inline">
              {canonicalProvinceLabel(me.province) ?? me.province}
            </span>
          </header>
          <p className="mb-4 max-w-2xl text-sm text-[color:var(--color-ink-soft)]">
            {t("cityDemandSub")}
          </p>
          <ul className="grid gap-2 md:grid-cols-2">
            {compass.cityDemand.map((row, i) => {
              const ratio = row.gap / Math.max(row.searches, 1);
              return (
                <li
                  key={i}
                  className="rounded-[var(--radius-sm)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] p-4"
                >
                  <Link
                    href={cityDemandSearchHref(row.skill, me.province) as never}
                    className="block text-[color:var(--color-ink)]"
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-sm font-medium">{row.skill}</span>
                      <span className="text-xs tabular text-[color:var(--color-ink-soft)]">
                        {t("cityDemandRow", {
                          searches: nfmt.format(row.searches),
                          matches: nfmt.format(row.matches),
                        })}
                      </span>
                    </div>
                    <div
                      className="mt-2 h-1.5 overflow-hidden rounded-full bg-[color:var(--color-surface-sunk)]"
                      aria-hidden="true"
                    >
                      <div
                        className="h-full rounded-full bg-[color:var(--color-accent)]"
                        style={{
                          width: `${Math.min(100, Math.round(ratio * 100))}%`,
                        }}
                      />
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Phase 21.2: "Your city's hotspots" (gated query; null, hidden). */}
      {cityDemand && <CityHotspotsCard data={cityDemand} />}

      {!me.academic && (
        <p className="mt-8">
          <StudentLaneDiscoveryCallout hasAcademic={false} variant="compact" />
        </p>
      )}
    </div>
  );

  return (
    <DashboardMasthead
      role="seeker"
      pageEyebrow={t("eyebrow")}
      pageTitle={t("title")}
      pageSubtitle={t("subtitle")}
    >
      {/* ───────────── Readiness: one glance, always on screen ───────────── */}
      <section
        aria-labelledby="anchor-h"
        className="mb-6 rounded-[var(--radius-md)] border-2 border-[color:var(--color-ink)] bg-[color:var(--color-paper)] p-5 md:p-6"
      >
        <div className="flex items-center gap-4 md:gap-6">
          {ring && (
            <ReadinessRing
              covered={ring.covered}
              total={ring.total}
              size={88}
              label={t("ready.ringLabel", {
                covered: ring.covered,
                total: ring.total,
              })}
            />
          )}
          <div className="min-w-0">
            <div className="text-[0.7rem] uppercase tracking-[0.24em] text-[color:var(--color-accent)]">
              {t("ready.eyebrow")}
            </div>
            <h2
              id="anchor-h"
              className="mt-1 font-display text-xl leading-snug md:text-3xl"
            >
              {headline}
            </h2>
            <p className="mt-1 text-sm text-[color:var(--color-ink-soft)]">
              {headlineSub}
            </p>
          </div>
        </div>
        <div className="mt-4 border-t border-dashed border-[color:var(--color-hairline)] pt-3">
          <WeekGoal week={week} />
        </div>
      </section>

      <CompassTabs
        label={t("tabs.label")}
        initial={initialTab}
        tabs={[
          { id: "next", label: t("tabs.next"), panel: nextPanel },
          {
            id: "route",
            label: routeMap ? t("tabs.route") : t("tabs.skills"),
            panel: routePanel,
          },
          {
            id: "learning",
            label: t("tabs.learning"),
            count: activeLearningSkills.size,
            panel: learningPanel,
          },
          {
            id: "opportunities",
            label: t("tabs.opportunities"),
            panel: opportunitiesPanel,
          },
        ]}
      />

      {/* How it works, the honesty note and the help links: one tap away
          instead of three always-open blocks above the content. */}
      <details className="group mt-12 rounded-[var(--radius-md)] border border-dashed border-[color:var(--color-ink)] bg-[color:var(--color-surface)]">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 text-[0.72rem] uppercase tracking-[0.22em] text-[color:var(--color-ink)] [&::-webkit-details-marker]:hidden">
          <span className="flex items-center gap-2">
            <SebenzaStar className="size-3.5" aria-hidden="true" />
            {t("how.title")}
          </span>
          <span
            aria-hidden="true"
            className="text-lg leading-none transition-transform duration-200 group-open:rotate-45"
          >
            +
          </span>
        </summary>
        <div className="compass-reveal px-5 pb-5">
          <ol className="grid gap-3 text-sm text-[color:var(--color-ink)] md:grid-cols-3">
            {(
              [
                "step1",
                "step2",
                learningPathsOn ? "step3" : "step3NoPaths",
              ] as const
            ).map((step, i) => (
              <li key={step} className="flex items-start gap-2.5">
                <span className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-[color:var(--color-ink)] font-display text-xs text-[color:var(--color-paper)]">
                  {i + 1}
                </span>
                <span>{t(`how.${step}`)}</span>
              </li>
            ))}
          </ol>
          {compass.demandBasis === "national" && (
            <p className="mt-4 border-l-2 border-[color:var(--color-accent)] pl-3 text-sm text-[color:var(--color-ink)]">
              {t("nationalBasis")}
            </p>
          )}
          <p className="mt-4 max-w-3xl text-sm text-[color:var(--color-ink-soft)]">
            <span className="font-medium text-[color:var(--color-ink)]">
              {t("honestNote")}:{" "}
            </span>
            {t("honestBody")}
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <HelpLink
              role="seeker"
              slug="career-compass-recommendations"
              label={t("help.how")}
            />
            {learningPathsOn && (
              <HelpLink
                role="seeker"
                slug="learning-paths-and-proficiency"
                label={t("help.paths")}
              />
            )}
            <HelpLink
              role="seeker"
              slug="finding-the-right-course"
              label={t("help.course")}
            />
            <HelpLink
              role="seeker"
              slug="cost-and-free-alternatives"
              label={t("help.free")}
            />
            <HelpLink
              role="seeker"
              slug="upgrading-to-verified"
              label={t("help.verified")}
            />
            <HelpLink
              role="seeker"
              slug="adjacent-roles-and-skill-gaps"
              label={t("help.adjacent")}
            />
            <HelpLink
              role="seeker"
              slug="switching-profession"
              label={t("help.switching")}
            />
            <HelpLink
              role="seeker"
              slug="discovering-employers"
              label={t("help.employers")}
            />
            <HelpLink
              role="seeker"
              slug="following-employers"
              label={t("help.following")}
            />
            {me.academic && (
              <HelpLink
                role="seeker"
                slug="student-progression-tracker"
                label={t("help.timeline")}
              />
            )}
          </div>
        </div>
      </details>
    </DashboardMasthead>
  );
}

// ──────────────────────────────────────────────────────────────────────────────

/**
 * Phase 11.4.5  recommended-employers section wrapper.
 *
 * Loads the leaderboard + the seeker's current follow set so the
 * card can render each row with its correct initial Follow state.
 * Renders nothing when no orgs clear the k=10 suppression floor.
 */
async function RecommendedEmployersSection({
  profession,
  province,
}: {
  profession: string;
  province: string;
}) {
  const rows = await topEmployersByProfessionProvince({
    profession,
    province,
    limit: 10,
  });
  if (rows.length === 0) return null;
  const follows = await listMyFollows();
  const followed = new Set(follows.map((f) => f.orgId));
  return (
    <RecommendedEmployersCard
      rows={rows}
      profession={profession}
      province={province}
      followed={followed}
    />
  );
}

/**
 * A long section that opens on tap. Native <details>, so it works before
 * any script has loaded and costs no client JavaScript.
 */
function Fold({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="group mt-6 border-t-2 border-[color:var(--color-ink)]">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 py-3 font-display text-xl [&::-webkit-details-marker]:hidden">
        <h3>{title}</h3>
        <span
          aria-hidden="true"
          className="text-xl leading-none text-[color:var(--color-ink-soft)] transition-transform duration-200 group-open:rotate-45"
        >
          +
        </span>
      </summary>
      <div className="compass-reveal compass-stack pb-2">{children}</div>
    </details>
  );
}

/**
 * Phase 11.2.6  city-demand row -> /search drill-down.
 *
 * The city-demand table holds free-text skill labels (e.g. "Data
 * engineering") and the seeker's province as a display string (e.g.
 * "Gauteng"). The /search page expects a query string + a kebab-case
 * province slug. We slugify in place; D5 keeps the link pointing at the
 * public search surface (the seeker runs the search the way any visitor
 * would, no new auth surface).
 */
function cityDemandSearchHref(skillLabel: string, province: string): string {
  const slug = (s: string) => s.toLowerCase().replace(/\s+/g, "-");
  return `/search?q=${encodeURIComponent(skillLabel)}&province=${encodeURIComponent(
    slug(province),
  )}`;
}

function LearningPathCard({
  path,
  t,
  livingCatalog = false,
}: {
  path: LearningPath;
  t: (k: string, v?: Record<string, string | number>) => string;
  livingCatalog?: boolean;
}) {
  return (
    <li className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] p-5">
      <header className="flex items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-[0.62rem] uppercase tracking-[0.22em] text-[color:var(--color-ink-soft)]">
            <ProviderChip kind={path.providerKind} />
            <CostChip cost={path.cost} />
            {path.national && (
              <span className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-[color:var(--color-hairline)] px-2 py-0.5 text-[color:var(--color-ink-soft)]">
                <Globe2 className="size-3" aria-hidden="true" />
                {t("national")}
              </span>
            )}
          </div>
          <h3 className="mt-2 font-display text-lg">{path.title}</h3>
          <p className="text-sm text-[color:var(--color-ink-soft)]">
            {path.provider}
          </p>
        </div>
        <GraduationCap
          className="size-5 shrink-0 text-[color:var(--color-ink-soft)]"
          aria-hidden="true"
        />
      </header>

      <dl className="grid grid-cols-2 gap-3 text-xs">
        <div>
          <dt className="text-[0.62rem] uppercase tracking-[0.22em] text-[color:var(--color-ink-soft)]">
            Duration
          </dt>
          <dd className="font-display tabular text-base">
            {t("duration", { weeks: path.durationWeeks })}
          </dd>
        </div>
        <div>
          <dt className="text-[0.62rem] uppercase tracking-[0.22em] text-[color:var(--color-ink-soft)]">
            {t("cost")}
          </dt>
          <dd className="text-sm">{path.costNote ?? COST_LABEL[path.cost]}</dd>
        </div>
      </dl>

      <p className="border-t border-dashed border-[color:var(--color-hairline)] pt-3 text-sm">
        <span className="text-[0.62rem] uppercase tracking-[0.22em] text-[color:var(--color-ink-soft)]">
          {t("outcome")}:
        </span>{" "}
        {path.outcome}
      </p>

      {path.unlocksSkills.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {path.unlocksSkills.map((s) => (
            <span
              key={s}
              className="rounded-[var(--radius-pill)] bg-[color:var(--color-surface-sunk)] px-2 py-0.5 text-[0.62rem] text-[color:var(--color-ink)]"
            >
              {s}
            </span>
          ))}
        </div>
      )}

      {/* Phase 11.2.1  outbound CTA. Honest fallback when no URL is on
          file: a quiet hint, not a dead button. The "Reviewed" chip
          (when set) sits next to the CTA  editorial trust signal. */}
      <div className="flex flex-wrap items-center gap-2 border-t border-dashed border-[color:var(--color-hairline)] pt-3">
        {path.url ? (
          <OpenLearningPathButton
            url={path.url}
            title={path.title}
            provider={path.provider}
            providerKind={path.providerKind}
          />
        ) : (
          <p className="text-xs italic text-[color:var(--color-ink-soft)]">
            Provider link coming, search &ldquo;{path.title}&rdquo; on Google
            for now.
          </p>
        )}
        {path.sebenzaReviewed && (
          <span
            className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-[color:var(--color-brand)] bg-[color:var(--color-brand-tint)] px-2 py-0.5 text-[0.62rem] uppercase tracking-[0.18em] text-[color:var(--color-brand-strong)]"
            title="Sebenza editorial team reviewed this provider + course."
          >
            Reviewed
          </span>
        )}
      </div>

      {/* Phase 18.1  seeker path-review feedback loop (flag-gated). */}
      {livingCatalog && path.id && (
        <PathReviewControl
          pathId={path.id}
          reviewCount={path.reviewCount}
          recommendCount={path.recommendCount}
        />
      )}
    </li>
  );
}

function ProviderChip({ kind }: { kind: LearningProviderKind }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface-sunk)] px-2 py-0.5 text-[color:var(--color-ink)]">
      {PROVIDER_LABEL[kind]}
    </span>
  );
}

function CostChip({ cost }: { cost: LearningCost }) {
  const palette: Record<LearningCost, string> = {
    free: "border-[color:var(--color-brand)] bg-[color:var(--color-brand-tint)] text-[color:var(--color-brand-strong)]",
    subsidised:
      "border-[color:var(--color-accent)] bg-[color:var(--color-accent-tint)] text-[color:var(--color-accent)]",
    paid: "border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] text-[color:var(--color-ink-soft)]",
  };
  return (
    <span
      className={
        "inline-flex items-center gap-1 rounded-[var(--radius-pill)] border px-2 py-0.5 " +
        palette[cost]
      }
    >
      {COST_LABEL[cost]}
    </span>
  );
}

function AdjacentProfessionCard({
  adj,
  t,
  currentProfession,
}: {
  adj: AdjacentProfession;
  t: (k: string, v?: Record<string, string | number>) => string;
  currentProfession: string;
}) {
  const pct = Math.round(adj.overlap * 100);
  return (
    <li className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] p-5">
      <header>
        <div className="text-[0.62rem] uppercase tracking-[0.22em] text-[color:var(--color-ink-soft)]">
          Adjacent role
        </div>
        <h3 className="font-display text-lg">{adj.profession.label}</h3>
      </header>

      <div>
        <div className="flex items-baseline justify-between text-xs text-[color:var(--color-ink-soft)]">
          <span>{t("overlap", { percent: pct })}</span>
          <span className="font-display tabular text-base text-[color:var(--color-brand-strong)]">
            {pct}%
          </span>
        </div>
        <div
          className="mt-1 h-1.5 overflow-hidden rounded-full bg-[color:var(--color-surface-sunk)]"
          aria-hidden="true"
        >
          <div
            className="h-full bg-[color:var(--color-brand)]"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      <div>
        <div className="text-[0.62rem] uppercase tracking-[0.22em] text-[color:var(--color-ink-soft)]">
          {t("missing")}
        </div>
        <ul className="mt-1 flex flex-wrap gap-1.5">
          {adj.missingSkills.map((s) => (
            <li
              key={s}
              className="rounded-[var(--radius-pill)] border border-dashed border-[color:var(--color-accent)] bg-[color:var(--color-accent-tint)] px-2 py-0.5 text-[0.7rem] text-[color:var(--color-accent)]"
            >
              {s}
            </li>
          ))}
        </ul>
      </div>

      {adj.demandHint && (
        <p className="border-t border-dashed border-[color:var(--color-hairline)] pt-3 text-xs italic text-[color:var(--color-ink-soft)]">
          {adj.demandHint}
        </p>
      )}

      {/* Phase 11.2.8  pivot pathway. Opens a modal that explains the
          full consequence before the switch lands. Reversible from the
          profile editor; the modal copy makes that explicit. */}
      <div className="border-t border-dashed border-[color:var(--color-hairline)] pt-3">
        <AdjacentProfessionSwitch
          currentProfession={currentProfession}
          nextProfession={adj.profession.label}
        />
      </div>
    </li>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// Student lane  the academic-context section of the Career compass.

function StudentLane({
  academic,
  snapshot,
  locale,
  nfmt,
  t,
}: {
  academic: import("@/lib/mock/types").AcademicProfile;
  snapshot: import("@/lib/mock/academic").StudentSnapshot;
  locale: string;
  nfmt: Intl.NumberFormat;
  t: (k: string, v?: Record<string, string | number>) => string;
}) {
  const monthsLeft = Math.max(0, monthsUntil(academic.expectedGraduation));
  const gradFmt = new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "long",
  }).format(
    (() => {
      const [y, m] = academic.expectedGraduation.split("-").map(Number);
      return new Date(y ?? 2026, (m ?? 1) - 1, 1);
    })(),
  );

  return (
    <section
      aria-labelledby="student-h"
      className="mt-10 overflow-hidden rounded-[var(--radius-md)] border-2 border-[color:var(--color-ink)]"
    >
      {/* Lane header */}
      <header className="bg-[color:var(--color-ink)] p-5 text-[color:var(--color-paper)] md:p-8">
        <div className="grid gap-6 md:grid-cols-[auto_1fr_auto] md:items-end">
          <span
            aria-hidden="true"
            className="inline-flex size-14 items-center justify-center rounded-full bg-[color:var(--color-accent)] text-[color:var(--color-ink)]"
          >
            <GraduationCap className="size-7" />
          </span>
          <div>
            <div className="text-[0.7rem] uppercase tracking-[0.24em] text-[color:var(--color-accent)]">
              {t("lane")} · {academic.institutionLabel}
            </div>
            <h2
              id="student-h"
              className="mt-1 font-display text-2xl leading-tight md:text-3xl"
            >
              {t("headline")}
            </h2>
            <p className="mt-2 max-w-2xl text-[color:var(--color-paper)]/80">
              {t("subhead", {
                months: monthsLeft,
                programme: academic.programme,
              })}
            </p>
          </div>
          <div className="text-right">
            <div className="text-[0.62rem] uppercase tracking-[0.22em] text-[color:var(--color-paper)]/60">
              {t("graduating")}
            </div>
            <div className="font-display tabular text-2xl">{gradFmt}</div>
            <div className="text-[0.62rem] text-[color:var(--color-paper)]/60">
              {t("duration", { months: monthsLeft })}
            </div>
          </div>
        </div>
      </header>

      <div className="space-y-8 bg-[color:var(--color-paper)] p-5 md:p-8">
        {/* Bridge headline */}
        <p className="font-display text-lg italic text-[color:var(--color-ink-soft)]">
          {snapshot.bridgeHeadline}
        </p>

        {/* Electives  hidden when the programme has no covered demand cells
            yet (Phase 23.1: real data or nothing). */}
        {snapshot.electives.length > 0 && monthsLeft > 0 && (
          <section aria-labelledby="elec-h">
            <header className="mb-4 flex items-baseline justify-between border-b border-[color:var(--color-hairline)] pb-2">
              <h3 id="elec-h" className="font-display text-xl">
                {t("electivesTitle")}
              </h3>
              <span className="hidden text-[0.62rem] uppercase tracking-[0.22em] text-[color:var(--color-ink-soft)] md:inline">
                Inside your degree
              </span>
            </header>
            <p className="mb-4 max-w-2xl text-sm text-[color:var(--color-ink-soft)]">
              {t("electivesSub")}
            </p>
            <ul className="grid gap-4 md:grid-cols-3">
              {snapshot.electives.map((e, i) => (
                <ElectiveCard key={i} elective={e} nfmt={nfmt} t={t} />
              ))}
            </ul>
          </section>
        )}

        {/* Programmes  hidden when no live listing matches the field. */}
        {snapshot.programmes.length > 0 && (
          <section aria-labelledby="prog-h">
            <header className="mb-4 flex items-baseline justify-between border-b border-[color:var(--color-hairline)] pb-2">
              <h3 id="prog-h" className="font-display text-xl">
                {t("programmesTitle")}
              </h3>
              <span className="hidden text-[0.62rem] uppercase tracking-[0.22em] text-[color:var(--color-ink-soft)] md:inline">
                Public sector listed first
              </span>
            </header>
            <p className="mb-4 max-w-2xl text-sm text-[color:var(--color-ink-soft)]">
              {t("programmesSub")}
            </p>
            <ul className="grid gap-4 md:grid-cols-2">
              {snapshot.programmes.slice(0, 2).map((p, i) => (
                <ProgrammeCard key={i} programme={p} t={t} />
              ))}
            </ul>
            {snapshot.programmes.length > 2 && (
              <details className="group mt-4">
                <summary className="inline-flex min-h-10 cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-[color:var(--color-ink)] underline decoration-[color:var(--color-accent)] decoration-2 underline-offset-4 group-open:hidden [&::-webkit-details-marker]:hidden">
                  {t("showMoreProgrammes", {
                    n: snapshot.programmes.length - 2,
                  })}
                </summary>
                <ul className="compass-reveal grid gap-4 md:grid-cols-2">
                  {snapshot.programmes.slice(2).map((p, i) => (
                    <ProgrammeCard key={i} programme={p} t={t} />
                  ))}
                </ul>
              </details>
            )}
          </section>
        )}

        {/* Destinations  REAL confirmed placements (k-floor suppressed);
            below the floor the section hides rather than fabricating. */}
        {snapshot.destinations.length > 0 && (
          <Fold
            title={t("destinationsTitle", { programme: academic.programme })}
          >
            <p className="mb-4 max-w-2xl text-sm text-[color:var(--color-ink-soft)]">
              {t("destinationsSub")}
            </p>
            <ul className="overflow-hidden rounded-[var(--radius-md)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)]">
              {snapshot.destinations.map((d, i) => (
                <DestinationRow key={i} destination={d} nfmt={nfmt} t={t} />
              ))}
            </ul>
          </Fold>
        )}

        {/* Supplementary */}
        {snapshot.supplementarySkills.length > 0 && (
          <section aria-labelledby="supp-h">
            <header className="mb-3 flex items-baseline justify-between border-b border-[color:var(--color-hairline)] pb-2">
              <h3 id="supp-h" className="font-display text-xl">
                {t("supplementaryTitle")}
              </h3>
            </header>
            <p className="mb-3 max-w-2xl text-sm text-[color:var(--color-ink-soft)]">
              {t("supplementarySub")}
            </p>
            <ul className="flex flex-wrap gap-2">
              {snapshot.supplementarySkills.map((s) => (
                <li
                  key={s.slug}
                  className="rounded-[var(--radius-pill)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] px-3 py-1.5 text-sm"
                >
                  {s.label}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </section>
  );
}

function ElectiveCard({
  elective,
  nfmt,
  t,
}: {
  elective: ProgrammeElective;
  nfmt: Intl.NumberFormat;
  t: (k: string, v?: Record<string, string | number>) => string;
}) {
  return (
    <li className="rounded-[var(--radius-md)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] p-5">
      <div className="text-[0.62rem] uppercase tracking-[0.22em] text-[color:var(--color-accent)]">
        Elective
      </div>
      <h4 className="mt-1 font-display text-lg">{elective.skill.label}</h4>
      <p className="mt-1 text-xs text-[color:var(--color-ink-soft)]">
        <span className="font-medium text-[color:var(--color-ink)]">
          {t("curriculumHint")}:
        </span>{" "}
        {elective.curriculumHint}
      </p>
      <p className="mt-3 text-sm">{elective.detail}</p>
      <p className="mt-3 border-t border-dashed border-[color:var(--color-hairline)] pt-2 text-xs text-[color:var(--color-ink-soft)]">
        {t("demandSignal", {
          searches: nfmt.format(elective.demandSignal.searches),
          matches: nfmt.format(elective.demandSignal.matches),
        })}
      </p>
    </li>
  );
}

function ProgrammeCard({
  programme,
  t,
}: {
  programme: OpportunityProgramme;
  t: (k: string, v?: Record<string, string | number>) => string;
}) {
  const Icon = SECTOR_ICON[programme.sector];
  const statusPalette = {
    open: "bg-[color:var(--color-brand)] text-white",
    closing_soon:
      "bg-[color:var(--color-accent)] text-[color:var(--color-ink)]",
    closed:
      "border border-[color:var(--color-hairline)] text-[color:var(--color-ink-soft)]",
  }[programme.applicationStatus];

  return (
    <li className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] p-5">
      <header className="flex items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-[0.62rem] uppercase tracking-[0.22em] text-[color:var(--color-ink-soft)]">
            <span className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface-sunk)] px-2 py-0.5">
              <Icon className="size-3" aria-hidden="true" />
              {SECTOR_LABEL[programme.sector]}
            </span>
            <span className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface-sunk)] px-2 py-0.5">
              {PROGRAMME_KIND_LABEL[programme.kind]}
            </span>
            <span
              className={
                "rounded-[var(--radius-pill)] px-2 py-0.5 " + statusPalette
              }
            >
              {APPLICATION_STATUS_LABEL[programme.applicationStatus]}
            </span>
            {programme.saqaRecognised && (
              <span className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-[color:var(--color-brand)] bg-[color:var(--color-brand-tint)] px-2 py-0.5 text-[color:var(--color-brand-strong)]">
                {t("saqaChip")}
              </span>
            )}
          </div>
          <h4 className="mt-2 font-display text-lg">{programme.title}</h4>
          <p className="text-sm text-[color:var(--color-ink-soft)]">
            {programme.organisation}
          </p>
        </div>
      </header>

      <dl className="grid grid-cols-2 gap-3 text-xs">
        <div>
          <dt className="text-[0.62rem] uppercase tracking-[0.22em] text-[color:var(--color-ink-soft)]">
            Duration
          </dt>
          <dd className="font-display tabular text-base">
            {t("duration", { months: programme.durationMonths })}
          </dd>
        </div>
        <div>
          <dt className="text-[0.62rem] uppercase tracking-[0.22em] text-[color:var(--color-ink-soft)]">
            Closing
          </dt>
          <dd className="text-sm">{programme.applicationHint}</dd>
        </div>
      </dl>

      <div>
        <div className="text-[0.62rem] uppercase tracking-[0.22em] text-[color:var(--color-ink-soft)]">
          <MapPin className="mr-1 inline size-3" aria-hidden="true" />
          {programme.cities.join(" · ")}
        </div>
      </div>

      <p className="border-t border-dashed border-[color:var(--color-hairline)] pt-3 text-xs">
        <span className="text-[0.62rem] uppercase tracking-[0.22em] text-[color:var(--color-ink-soft)]">
          {t("eligibility")}:
        </span>{" "}
        <span className="text-[color:var(--color-ink-soft)]">
          {programme.eligibility}
        </span>
      </p>
    </li>
  );
}

const SECTOR_ICON = {
  public: Landmark,
  corporate: Building2,
  ngo: Briefcase,
  startup: Briefcase,
} as const;

function DestinationRow({
  destination,
  nfmt,
  t,
}: {
  destination: GraduateDestination;
  nfmt: Intl.NumberFormat;
  t: (k: string, v?: Record<string, string | number>) => string;
}) {
  const pct = Math.round(destination.share * 100);
  return (
    <li className="grid grid-cols-1 gap-3 border-t border-[color:var(--color-hairline)] px-5 py-3 first:border-t-0 md:grid-cols-[1fr_auto_auto] md:items-center">
      <span>{destination.destination}</span>
      <div className="flex items-center gap-3">
        <div
          className="h-1.5 w-40 overflow-hidden rounded-full bg-[color:var(--color-surface-sunk)]"
          aria-hidden="true"
        >
          <div
            className="h-full bg-[color:var(--color-brand)]"
            style={{ width: `${pct}%` }}
          />
        </div>
        <span className="font-display tabular text-base">{pct}%</span>
      </div>
      <span className="text-xs text-[color:var(--color-ink-soft)]">
        {destination.medianMonthsToPlacement
          ? t("medianMonths", { months: destination.medianMonthsToPlacement })
          : t("notPlaced")}
      </span>
    </li>
  );
}
