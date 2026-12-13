/**
 * Phase 9.8.2  Reverse-matching ("Find matches") for a vacancy.
 *
 * Reuses the Phase 4 ranking SQL (`searchProfilesQuery`) with filters
 * derived from the vacancy. ONE ranking source of truth  there is no
 * parallel matcher.
 *
 * 2026-12-06: required skills RANK the list (coverage first), they no
 * longer exclude anyone; people just outside the exact set render in a
 * separate "Close matches" section that bulk selection never touches. Citizen highlighting comes via the existing
 * `citizen_boost` (NOT a new gate; §CRITICAL in PHASE_9_8_PLAN.md).
 *
 * Honest-supply line at the top: "N SA citizens · M candidates match
 * this vacancy." Computed from `countMatchesByCitizenship` (full match
 * set, independent of the SEARCH_LIMIT-capped list below). Sticky so
 * it stays visible while the employer scrolls the candidate list
 * mobile-first per the §UX/UI quality bar.
 *
 * Respects all existing redaction: TalentRosterItem renders the same
 * cells the public /search uses (no ID number, no documents, no raw
 * contact). Reveal stays the audited Phase 5 dossier flow  the
 * "Open dossier" link below each candidate is the existing path.
 *
 * Phase 9.8.4 will add the bulk-invite affordance on top of this
 * surface; 9.8.2 is just the match view.
 */

import { requirementCount } from "@/lib/vacancy/skill-requirements";
import { setRequestLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { inArray } from "drizzle-orm";
import { DashboardMasthead } from "@/components/layout/DashboardMasthead";
import { verifyEmployer } from "@/lib/auth/dal";
import {
  getMyOrgRole,
  getMyVacancy,
  matchVacancyCandidates,
} from "@/lib/employer/vacancies";
import { canEditVacancies } from "@/lib/employer/vacancies-types";
import { getInvitedProfileIdsForVacancy } from "@/lib/employer/invitations";
import {
  addToVacancyShortlist,
  getVacancyShortlistProfileIds,
  removeFromVacancyShortlist,
} from "@/lib/employer/vacancy-shortlists";
import { TalentRosterItem } from "@/components/ui/TalentRosterItem";
import { VacancyStatusChip } from "@/components/feature/employer/vacancies/VacancyStatusChip";
import { BulkInviteIsland } from "@/components/feature/employer/vacancies/BulkInviteIsland";
import { PROVINCES, PROFESSIONS, findCityBySlug } from "@/lib/mock/taxonomy";
import { formatVacancyLocation } from "@/lib/employer/vacancies-display";
import { getSetting } from "@/lib/admin/settings";
import { getProfessions } from "@/lib/taxonomy/query";
import { listInvitationsForVacancy } from "@/lib/employer/invitations";
import { getPlacementsForVacancy } from "@/lib/employer/placements";
import { fillState } from "@/lib/employer/vacancy-fill";
import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { ChevronLeft, MapPin, Search, Users } from "lucide-react";
import { HelpLink } from "@/components/feature/help/HelpLink";

export const revalidate = 0;

export default async function VacancyMatchPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const session = await verifyEmployer();

  const vacancy = await getMyVacancy(id);
  if (!vacancy) notFound();

  const [match, role, alreadyInvitedProfileIds, verificationVisible, shortlistedProfileIds] =
    await Promise.all([
      // Phase 32.1.2  takes the ID and re-resolves org-scoped inside the
      // action (it no longer trusts a caller-supplied VacancyRow).
      matchVacancyCandidates(vacancy.id),
      getMyOrgRole(),
      getInvitedProfileIdsForVacancy(vacancy.id),
      getSetting<boolean>("feature_flag_verification_badges_visible"),
      getVacancyShortlistProfileIds(vacancy.id),
    ]);

  // G1  the seat maths needs who has already accepted or been hired,
  // not just the target on the vacancy row.
  const [invitationsForFill, placementsForFill] = await Promise.all([
    listInvitationsForVacancy(vacancy.id),
    getPlacementsForVacancy(vacancy.id),
  ]);
  const tm = await getTranslations("employerVacancies.match");
  const fill = fillState({
    positions: vacancy.positions,
    acceptedCount: invitationsForFill.filter(
      (i) => i.state === "accepted" || i.state === "accepted_with_notice",
    ).length,
    placementCount: placementsForFill.length,
  });
  // `getMyVacancy` already resolved above, so a null here means the row
  // vanished mid-request  treat it the same as not-found.
  if (!match) notFound();
  const { candidates, counts, filters, closeMatches } = match;
  const allRows = [...candidates, ...closeMatches];
  const canInvite =
    canEditVacancies(role) &&
    (vacancy.status === "open" || vacancy.status === "draft");

  // Resolve handle  profileId for the candidates on this page so the
  // bulk-invite client island can submit profile IDs (the Server Action
  // accepts profile IDs; the public profile shape only carries the
  // handle to keep /search payloads minimal). One round trip; the list
  // is SEARCH_LIMIT-capped at 50 rows.
  const handleToProfileId = new Map<string, string>();
  if (allRows.length > 0) {
    const db = getDb();
    const rows = await db
      .select({ id: schema.profiles.id, handle: schema.profiles.handle })
      .from(schema.profiles)
      .where(
        inArray(
          schema.profiles.handle,
          allRows.map((c) => c.handle),
        ),
      );
    for (const r of rows) handleToProfileId.set(r.handle, r.id);
  }

  // 2026-08-24  LIVE taxonomy, not the frozen constant (founder rule:
  // the system is live; mock data never resolves real labels). The
  // constant remains only as the empty-DB fallback inside getProfessions.
  const liveProfessions = await getProfessions();
  const professionLabel =
    liveProfessions.find((p) => p.slug === vacancy.professionSlug)?.label ??
    PROFESSIONS.find((p) => p.slug === vacancy.professionSlug)?.label ??
    vacancy.professionSlug;
  // Phase 13.9  single source of truth for location rendering.
  const provinceLabel = formatVacancyLocation({
    provinceSlug: vacancy.provinceSlug,
    citySlug: vacancy.citySlug,
    workAvailability: vacancy.workAvailability,
  });
  // Phase 16.2.1/16.3.2  the vacancy's city is the viewer-context for
  // "Same city" legibility on each candidate row (transport-cost reality
  // at a glance). NULL for any-province / city-less vacancies  no chip.
  const vacancyCityLabel = vacancy.citySlug
    ? (findCityBySlug(vacancy.citySlug)?.label ?? null)
    : null;

  // "Refine in search" jumps to the public /search with the same filters
  // pre-filled. The employer keeps the workflow context here on /match;
  // the link is for cases where they want to broaden / narrow ad-hoc.
  const refineQs = new URLSearchParams();
  // The matcher filters on the exact profession now, so the hand-off
  // carries it as the profession filter (not as loose free text).
  if (filters.profession) refineQs.set("profession", filters.profession);
  if (filters.province) refineQs.set("province", filters.province);
  if (filters.seniority) refineQs.set("seniority", filters.seniority);
  const refineHref =
    `/search${refineQs.toString() ? `?${refineQs.toString()}` : ""}`;

  // Requirements, not raw skills: an "any one of" group counts once.
  const skillTotal = requirementCount(vacancy.skillSlugs, vacancy.skillAnyOf);
  const vacancyProfessionLower = professionLabel.toLowerCase();

  /** One roster row for the invite island. `tier` marks a close match. */
  const toItem = (p: (typeof allRows)[number], tier?: "close") => {
    const profileId = handleToProfileId.get(p.handle);
    if (!profileId) return null; // shouldn't happen; guard anyway
    // Phase 13.10 D6  honest disclosure when the seeker
    // surfaced via a secondary-profession match rather
    // than her primary. Computed off the rendered roster
    // row's profession + secondaryProfessions vs the
    // vacancy's profession label  no extra query.
    const primaryMatches =
      p.profession.toLowerCase() === vacancyProfessionLower;
    const secondaryMatches =
      !primaryMatches &&
      (p.secondaryProfessions ?? []).some(
        (s) => s.toLowerCase() === vacancyProfessionLower,
      );
    // Why a close match is here, in plain words, before the employer
    // decides to tick it.
    const closeNote =
      tier !== "close"
        ? null
        : p.closeReason === "level"
          ? p.seniority
            ? tm("closeLevel", { level: p.seniority })
            : tm("closeLevelUnstated")
          : tm("closeSkills", {
              matched: Math.min(p.matchedSkillCount, skillTotal),
              total: skillTotal,
            });
    return {
      profileId,
      ...(tier ? { tier } : {}),
      handle: p.handle,
      displayName: p.displayName,
      alreadyInvited: alreadyInvitedProfileIds.has(profileId),
      shortlisted: shortlistedProfileIds.has(profileId),
      meta: {
        workAvailability: p.workAvailability,
        yearsExperience: p.yearsExperience ?? null,
        isCitizen: p.isCitizen,
        statusConfirmedAt: p.statusConfirmedAt,
        completeness: p.completeness,
      },
      row: (
        <>
          <TalentRosterItem
            profile={p}
            locale={locale}
            highlightCitizen
            verificationVisible={verificationVisible}
            viewerCity={vacancyCityLabel}
          />
          <div className="-mt-2 mb-4 ml-16 flex flex-wrap items-center justify-end gap-3 text-xs">
            {/* Phase 13.10 D6  italic annotation that
                this candidate surfaced via a secondary
                profession, not her primary. Quiet (not a
                badge); positioned to the LEFT of the
                "Open dossier" CTA so the employer reads
                "why is this person here?" before clicking
                through. */}
            {closeNote && (
              <span className="mr-auto italic text-[color:var(--color-ink-soft)]">
                {closeNote}
              </span>
            )}
            {!closeNote && secondaryMatches && (
              <span
                className="mr-auto italic text-[color:var(--color-ink-soft)]"
                title={`Matched via secondary profession: ${professionLabel}. Her headline is ${p.profession}.`}
              >
                {tm("secondary", { profession: professionLabel })}
              </span>
            )}
            {/* 2026-08-24  informational skill coverage:
                how many of the vacancy's skills this
                candidate holds (alias-aware, capped at
                the vacancy's own count). Never changes
                the ordering; it explains it. */}
            {skillTotal > 0 && (
              <span
                className={`inline-flex items-center rounded-[var(--radius-pill)] border px-2 py-0.5 text-[0.65rem] uppercase tracking-[0.14em] ${
                  Math.min(p.matchedSkillCount, skillTotal) === skillTotal
                    ? "border-[color:var(--color-brand)] bg-[color:var(--color-brand-tint)] text-[color:var(--color-brand-strong)]"
                    : "border-[color:var(--color-hairline)] text-[color:var(--color-ink-soft)]"
                }`}
                title="How many of this vacancy's required skills the candidate lists (name variations counted)."
              >
                {tm("skillCoverage", {
                  matched: Math.min(p.matchedSkillCount, skillTotal),
                  total: skillTotal,
                })}
              </span>
            )}
            <Link
              href={`/employer/dossier/${p.handle}` as never}
              className="inline-flex h-9 items-center gap-2 rounded-[var(--radius-pill)] border border-[color:var(--color-ink)] px-3 font-medium text-[color:var(--color-ink)] hover:bg-[color:var(--color-ink)] hover:text-[color:var(--color-paper)]"
            >
              {tm("openDossier")}
            </Link>
          </div>
        </>
      ),
    };
  };
  const exactItems = candidates
    .map((p) => toItem(p))
    .filter((x): x is NonNullable<typeof x> => x !== null);
  const closeItems = closeMatches
    .map((p) => toItem(p, "close"))
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const nfmt = new Intl.NumberFormat(locale);

  return (
    <DashboardMasthead
      role="employer"
      pageEyebrow={tm("eyebrow")}
      pageTitle={vacancy.title}
      pageSubtitle={`${professionLabel}${vacancy.seniority ? ` · ${vacancy.seniority}` : ""} · ${provinceLabel}`}
    >
      {/* Back link + status chip strip  same idiom as the detail page,
          stays inside the page body since DashboardShell takes plain
          strings for the header slots. */}
      <div className="-mt-2 mb-4 flex flex-wrap items-center gap-3">
        <Link
          href={`/employer/vacancies/${vacancy.id}` as never}
          className="inline-flex items-center gap-1 text-xs uppercase tracking-[0.18em] text-[color:var(--color-ink-soft)] hover:text-[color:var(--color-ink)]"
        >
          <ChevronLeft className="size-3" aria-hidden="true" />
          {tm("back")}
        </Link>
        <span aria-hidden="true" className="text-[color:var(--color-ink-soft)]">·</span>
        <VacancyStatusChip status={vacancy.status} />
        <span aria-hidden="true" className="text-[color:var(--color-ink-soft)]">·</span>
        <span className="inline-flex items-center gap-1 text-xs text-[color:var(--color-ink-soft)]">
          <MapPin className="size-3" aria-hidden="true" />
          {provinceLabel}
        </span>
        <HelpLink slug="finding-matches" label={tm("helpMatches")} />
        <HelpLink slug="bulk-invite" label={tm("helpBulk")} />
      </div>

      {/* Honest-supply line  sticky on top so it stays visible while
          scrolling on mobile. Plain SA-citizen / candidate split per D6
          ("candidates" not "eligible"). */}
      <section
        aria-labelledby="supply-h"
        className="sticky top-0 z-10 -mx-5 mb-6 border-y-2 border-[color:var(--color-ink)] bg-[color:var(--color-brand-tint)] px-5 py-3 backdrop-blur md:mx-0 md:rounded-[var(--radius-md)] md:border-2"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div className="flex items-baseline gap-2">
            <Users
              className="size-4 self-center text-[color:var(--color-brand-strong)]"
              aria-hidden="true"
            />
            <h2
              id="supply-h"
              className="font-display text-lg leading-none text-[color:var(--color-ink)]"
            >
              {counts.total === 0
                ? tm("supplyNone")
                : tm("supply", { citizens: counts.saCitizen, total: counts.total })}
            </h2>
          </div>
          <Link
            href={refineHref as never}
            className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-pill)] border border-[color:var(--color-ink)] px-3 text-xs font-medium hover:bg-[color:var(--color-ink)] hover:text-[color:var(--color-paper)]"
          >
            <Search className="size-3.5" aria-hidden="true" />
            {tm("refine")}
          </Link>
        </div>
        {counts.total > 0 && counts.foreignNational > 0 && (
          <p className="mt-1 text-xs text-[color:var(--color-ink-soft)]">
            {tm("foreignNote", { count: counts.foreignNational })}
          </p>
        )}
      </section>

      {allRows.length === 0 ? (
        <div className="rounded-[var(--radius-md)] border border-dashed border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] p-8 text-center md:p-12">
          <Users
            className="mx-auto size-8 text-[color:var(--color-ink-soft)]"
            aria-hidden="true"
          />
          <h2 className="mt-4 font-display text-xl">{tm("emptyTitle")}</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-[color:var(--color-ink-soft)]">
            {tm("emptyBody", { profession: professionLabel, location: provinceLabel })}
          </p>
          {(vacancy.minYearsExperience != null || vacancy.minNqfLevel != null) && (
            <p className="mx-auto mt-3 max-w-md text-sm text-[color:var(--color-ink)]">
              {tm("emptyTip")}
            </p>
          )}
          <Link
            href={`/employer/vacancies/${vacancy.id}` as never}
            className="mt-6 inline-flex h-10 items-center gap-2 rounded-[var(--radius-pill)] border border-[color:var(--color-ink)] px-4 text-sm font-medium hover:bg-[color:var(--color-ink)] hover:text-[color:var(--color-paper)]"
          >
            {tm("emptyEdit")}
          </Link>
        </div>
      ) : (
        <>
          {!canInvite && (vacancy.status === "closed" || vacancy.status === "filled") && (
            <p className="mb-4 rounded-[var(--radius-sm)] border border-dashed border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] px-4 py-3 text-xs text-[color:var(--color-ink-soft)]">
              This vacancy is <strong>{vacancy.status}</strong>  invites
              are disabled. Re-open the vacancy if you want to reach out
              to new candidates.
            </p>
          )}
          {skillTotal > 0 && candidates.length > 1 && (
            <p className="mb-4 text-xs text-[color:var(--color-ink-soft)]">
              {tm("skillsRank", { total: skillTotal })}
            </p>
          )}
          <BulkInviteIsland
            closeHeader={
              <header className="mb-3 border-t-2 border-[color:var(--color-ink)] pt-4">
                <h2 className="font-display text-xl text-[color:var(--color-ink)]">
                  {tm("closeHeading")}
                </h2>
                <p className="mt-1 max-w-2xl text-sm text-[color:var(--color-ink-soft)]">
                  {tm("closeSub")}
                </p>
              </header>
            }
            noExactNote={
              <div className="rounded-[var(--radius-md)] border border-dashed border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] px-5 py-6">
                <h2 className="font-display text-lg">{tm("noExactTitle")}</h2>
                <p className="mt-1 max-w-2xl text-sm text-[color:var(--color-ink-soft)]">
                  {tm("noExactBody", { profession: professionLabel, location: provinceLabel })}
                </p>
              </div>
            }
            vacancyId={vacancy.id}
            vacancyTitle={vacancy.title}
            canInvite={canInvite}
            // Seat context that counts down: the target minus whoever
            // has already accepted or been hired.
            fill={fill}
            addToShortlistAction={async (profileId: string) => {
              "use server";
              const res = await addToVacancyShortlist({
                vacancyId: vacancy.id,
                profileId,
              });
              return res.ok ? { ok: true } : { ok: false, message: res.message };
            }}
            removeFromShortlistAction={async (profileId: string) => {
              "use server";
              const res = await removeFromVacancyShortlist({
                vacancyId: vacancy.id,
                profileId,
              });
              return res.ok ? { ok: true } : { ok: false, message: res.message };
            }}
            items={[...exactItems, ...closeItems]}
          />

          {candidates.length >= 50 && (
            <p className="mt-6 rounded-[var(--radius-sm)] border border-dashed border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] px-4 py-3 text-xs text-[color:var(--color-ink-soft)]">
              Top 50 ranked candidates shown. The honest-supply line
              above counts <strong>all {nfmt.format(counts.total)}</strong>
              {" "}matches across the platform, use Refine in search
              if you want to narrow the ranked view.
            </p>
          )}
        </>
      )}

      {/* Hidden session ref to silence the unused-var lint when this
          page later wires per-action audit-log calls. */}
      <span className="sr-only">Vacancy match · {session.id}</span>
    </DashboardMasthead>
  );
}
