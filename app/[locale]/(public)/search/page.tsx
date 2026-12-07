import { Link } from "@/i18n/navigation";
import { Fragment } from "react";
import { setRequestLocale, getTranslations } from "next-intl/server";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { SearchBar } from "@/components/feature/SearchBar";
import { SearchFilters } from "@/components/feature/SearchFilters";
import { TalentRosterItem } from "@/components/ui/TalentRosterItem";
import { EmptyState } from "@/components/ui/EmptyState";
import { SAChevron } from "@/components/ui/SAChevron";
import { dataProvider } from "@/lib/data/provider";
import type {
  SearchFilters as F,
  EmploymentStatus,
  Seniority,
  VerificationStatus,
  WorkAvailabilityKind,
  OpenToTag,
} from "@/lib/mock/types";
import { isOpenToTag } from "@/lib/mock/types";
import { findProvinceBySlug, findCityBySlug } from "@/lib/mock/taxonomy";
import { getProfessions } from "@/lib/taxonomy/query";
import { getSetting } from "@/lib/admin/settings";
import { ArrowRight, SearchX } from "lucide-react";
import { shouldShowJobSeekerHint } from "@/lib/search/job-hunt";
import { provinceSlugFor } from "@/lib/geo/canonical";
// Phase 13.8  per-row "Invite to vacancy" affordance for the
// employer view of /search. The page itself stays public; the
// detection + data load happens before render and the slot is
// either an island or null.
import { getSessionUser } from "@/lib/auth/dal";
import { getDb } from "@/db/client";
import * as schemaDb from "@/db/schema";
import { and, eq, inArray, isNull } from "drizzle-orm";
import {
  listMyOrgOpenVacancies,
  activeInvitationsByProfileForMyOrg,
  type OpenVacancyOption,
} from "@/lib/employer/vacancies";
import { formatVacancyLocation } from "@/lib/employer/vacancies-display";
import {
  InviteFromSearchButton,
  type InviteFromSearchVacancy,
} from "@/components/feature/employer/vacancies/InviteFromSearchButton";
// Phase 29.4  the seamless multi-select invite funnel: checkbox per row,
// floating action bar, sign-in / verification / vacancy-picker dialog.
import {
  SearchInviteProvider,
  SelectCandidateCheckbox,
  type SearchInviteViewer,
} from "@/components/feature/search/SearchInviteSelection";
import { localeAlternates } from "@/lib/seo";

interface SearchPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function asString(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

const WORK_AVAILABILITY_VALUES = new Set<WorkAvailabilityKind>([
  "casual",
  "part_time",
  "contract",
  "full_time",
  "remote",
  "hybrid",
]);

function parseAvailableFor(
  raw: string | undefined,
): WorkAvailabilityKind[] | undefined {
  if (!raw) return undefined;
  const out = raw
    .split(",")
    .map((s) => s.trim())
    .filter((s): s is WorkAvailabilityKind =>
      WORK_AVAILABILITY_VALUES.has(s as WorkAvailabilityKind),
    );
  return out.length > 0 ? out : undefined;
}

// Phase 11.5.1  parse the `?open_to=mentorship,freelance` query param.
function parseOpenTo(raw: string | undefined): OpenToTag[] | undefined {
  if (!raw) return undefined;
  const out = raw
    .split(",")
    .map((s) => s.trim())
    .filter((s): s is OpenToTag => isOpenToTag(s));
  return out.length > 0 ? out : undefined;
}

export async function generateMetadata({ params }: SearchPageProps) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "search" });
  // Phase 33  static description + canonical (D5: query-parameter
  // variants collapse onto the bare /search canonical; per-query pages
  // are deliberately not indexed).
  return {
    title: t("headingFallback"),
    description:
      "Search South Africa's national talent register by profession, province and skills. Live, freshness-weighted, consent-first profiles, free to browse.",
    alternates: localeAlternates("/search"),
  };
}

export default async function SearchPage({ params, searchParams }: SearchPageProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  const sp = await searchParams;
  const verificationVisible = await getSetting<boolean>(
    "feature_flag_verification_badges_visible",
  );
  // Every filter is checked against what it is allowed to be. A value
  // that is not a known province, a slug-shaped city or a listed option
  // is dropped (the search log had injection probes stored as a
  // "province"). Free text is capped.
  const query = (asString(sp.q) ?? "").slice(0, 200);
  const slugShaped = (v: string | undefined) =>
    v && /^[a-z0-9-]{1,60}$/.test(v) ? v : null;
  const oneOf = <T extends string>(v: string | undefined, allowed: readonly T[]) =>
    allowed.includes(v as T) ? (v as T) : null;
  const provinceSlug = provinceSlugFor(asString(sp.province));
  const filters: F = {
    query,
    profession: (asString(sp.profession) ?? "").slice(0, 120) || null,
    province: provinceSlug,
    city: provinceSlug ? slugShaped(asString(sp.city)) : null,
    status: oneOf<EmploymentStatus>(asString(sp.status), [
      "open_to_work",
      "employed",
      "self_employed",
      "studying",
      "unemployed",
    ]),
    seniority: oneOf<Seniority>(asString(sp.seniority), [
      "junior",
      "intermediate",
      "senior",
    ]),
    verification: oneOf<VerificationStatus>(asString(sp.verification), [
      "verified",
      "pending",
      "unverified",
    ]),
    highlightCitizens: sp.highlight === "1",
    openToInternships: sp.internships === "1",
    openToGraduateProgrammes: sp.graduates === "1",
    availableFor: parseAvailableFor(asString(sp.availableFor)),
    // Phase 11.5.1  "open to" tag filter. Comma-separated list of
    // canonical tags. Unknown values silently dropped.
    openTo: parseOpenTo(asString(sp.open_to)),
  };

  // 2026-12-06: attribute the search to the viewer's organisation when
  // they are a VERIFIED employer. Two effects: seekers who blocked that
  // org drop out of its results (the filter existed but nothing ever set
  // it), and the search_events row carries the org, which is the only
  // thing that lets the Compass call a search "employer demand".
  const viewer = await getSessionUser();
  if (viewer?.role === "employer") {
    const [org] = await getDb()
      .select({
        id: schemaDb.organizations.id,
        verification: schemaDb.organizations.verification,
      })
      .from(schemaDb.organizationMembers)
      .innerJoin(
        schemaDb.organizations,
        eq(schemaDb.organizationMembers.organizationId, schemaDb.organizations.id),
      )
      .where(eq(schemaDb.organizationMembers.userId, viewer.id))
      .limit(1);
    if (org?.verification === "verified") filters.callerOrgId = org.id;
  }

  // 50 per page. `?page=2` walks the rest of the match set; an
  // out-of-range page falls back to the last one that has rows.
  const PAGE_SIZE = 50;
  const requestedPage = Math.max(1, Math.floor(Number(asString(sp.page)) || 1));
  let page = requestedPage;
  let result = await dataProvider.searchProfiles(filters, {
    offset: (page - 1) * PAGE_SIZE,
  });
  if (page > 1 && result.profiles.length === 0) {
    const first = await dataProvider.searchProfiles(filters);
    page = Math.max(1, Math.ceil(first.total / PAGE_SIZE));
    result =
      page === 1
        ? first
        : await dataProvider.searchProfiles(filters, {
            offset: (page - 1) * PAGE_SIZE,
          });
  }
  const showJobSeekerHint = shouldShowJobSeekerHint({
    query,
    total: result.total,
    viewerRole: viewer?.role ?? null,
  });
  const pageCount = Math.max(1, Math.ceil(result.total / PAGE_SIZE));
  const firstShown = result.profiles.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const lastShown = (page - 1) * PAGE_SIZE + result.profiles.length;
  const pageHref = (n: number) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
      const value = asString(v);
      if (k !== "page" && value) qs.set(k, value);
    }
    if (n > 1) qs.set("page", String(n));
    const s = qs.toString();
    return s ? `/search?${s}` : "/search";
  };
  const t = await getTranslations("search");

  // ─── Phase 13.8  employer-only invite affordance on result rows ────
  //
  // The /search route is PUBLIC: we cannot call `verifyEmployer()` (it
  // would redirect non-employers to their role-home). So we detect
  // the viewer manually via the cached `getSessionUser()` + a single
  // org-membership lookup. The button only renders when:
  //
  //   1. The viewer is a signed-in employer.
  //   2. Their org's verification status is 'verified' (PII-touching
  //      action gate; matches the existing Phase 9.10 posture).
  //   3. The org has at least one OPEN vacancy  enforced inside the
  //      modal, but we still load the picker payload here so the
  //      button's first click is instant.
  //
  // Hide-not-disable: when the gate fails, no slot is emitted. The
  // "Verification-Honesty Rule" extends to UI affordances  never
  // advertise an action the viewer can't take.
  // `PublicProfile` (the search-result shape) intentionally exposes
  // `handle` only  the internal `profile.id` is the redacted-out
  // identifier needed to call `bulkInviteToVacancy`. We resolve handle
  //  id for the page-window result set in one extra query (cheap;
  // handle has a UNIQUE index) ONLY when the viewer is an employer.
  let inviteCtx: {
    vacancies: OpenVacancyOption[];
    /** Keyed by `handle` (the public identifier on the result row). */
    profileIdByHandle: Map<string, string>;
    /** Active invitations keyed by `profileId`. */
    activeInvitations: Map<string, Set<string>>;
  } | null = null;
  // Phase 29.4  which invite-funnel leg this viewer gets. NULL = no
  // selection UI at all (seeker / gov / admin: the action can never
  // apply to them  hide-not-disable).
  let inviteViewer: SearchInviteViewer | null = null;
  const session = await getSessionUser();
  if (!session) {
    inviteViewer = "logged_out";
  } else if (session.role === "employer") {
    const db = getDb();
    const orgRow = await db
      .select({
        verification: schemaDb.organizations.verification,
      })
      .from(schemaDb.organizationMembers)
      .innerJoin(
        schemaDb.organizations,
        eq(schemaDb.organizationMembers.organizationId, schemaDb.organizations.id),
      )
      .where(
        and(
          eq(schemaDb.organizationMembers.userId, session.id),
          isNull(schemaDb.organizationMembers.suspendedAt),
        ),
      )
      .limit(1);
    if (orgRow[0]?.verification === "verified") {
      inviteViewer = "employer_verified";
      const vacancies = await listMyOrgOpenVacancies();
      const handles = result.profiles.map((p) => p.handle);
      const idRows =
        handles.length > 0
          ? await db
              .select({
                id: schemaDb.profiles.id,
                handle: schemaDb.profiles.handle,
              })
              .from(schemaDb.profiles)
              .where(inArray(schemaDb.profiles.handle, handles))
          : [];
      const profileIdByHandle = new Map(
        idRows.map((r) => [r.handle, r.id] as const),
      );
      const profileIds = idRows.map((r) => r.id);
      const activeInvitations =
        vacancies.length > 0 && profileIds.length > 0
          ? await activeInvitationsByProfileForMyOrg(profileIds)
          : new Map<string, Set<string>>();
      inviteCtx = { vacancies, profileIdByHandle, activeInvitations };
    } else {
      // Employer without a verified org (incl. no org yet)  the funnel
      // shows the honest verification gate instead of the picker.
      inviteViewer = "employer_unverified";
    }
  }

  // The picker payload for the selection dialog (verified employers only;
  // empty for the other legs). Same location formatting as the per-row
  // single-invite island so the two pickers read identically.
  const pickerVacancies: InviteFromSearchVacancy[] = (
    inviteCtx?.vacancies ?? []
  ).map((v) => ({
    id: v.id,
    title: v.title,
    // Phase 29.4  drafts are invitable (the action always allowed it)
    // and now listed; the subtitle labels them honestly.
    locationLabel:
      formatVacancyLocation({
        provinceSlug: v.provinceSlug,
        citySlug: null,
        workAvailability: v.workAvailability,
      }) + (v.status === "draft" ? "  ·  Draft" : ""),
  }));

  const province = findProvinceBySlug(filters.province ?? undefined);
  const city = findCityBySlug(filters.city ?? undefined);
  const locationLabel = city?.label ?? province?.label ?? "South Africa";
  const nfmt = new Intl.NumberFormat(locale);

  // Phase 9.14.x  citizen split breakdown on the displayed slice.
  // Only meaningful when the "Highlight SA citizens" toggle is ON AND
  // both groups are present  otherwise the split is either vacuous
  // (all citizens) or a non-grouping (no citizens to highlight).
  // Wording follows the Citizen-Visibility Rule: "from other
  // nationalities" instead of clinical "non-citizens" / "foreign
  // nationals". Counts are over the displayed window (result.profiles),
  // not the full match  hence "shown first" framing.
  const citizenCount = result.profiles.filter((p) => p.isCitizen).length;
  const otherCount = result.profiles.length - citizenCount;
  const showCitizenSplit =
    (filters.highlightCitizens ?? false) &&
    citizenCount > 0 &&
    otherCount > 0;

  // Phase 23.4  the live profession list (admin-added ones searchable).
  const professions = await getProfessions();
  const inferredRole =
    professions.find(
      (p) =>
        query &&
        (p.label.toLowerCase().includes(query.toLowerCase()) ||
          query.toLowerCase().includes(p.label.toLowerCase())),
    )?.label ||
    // `||`, not `??`: an empty search box gives query "" (not null),
    // which slipped past the fallback and rendered "50 matches for  in".
    query ||
    "all professions";

  return (
    <>
      <SiteHeader />
      <main id="main">
        {/* Sticky editable search header  the query stays in front of you */}
        <div className="sticky top-[var(--site-header-offset)] z-20 transition-[top] duration-200 motion-reduce:transition-none border-b border-[color:var(--color-hairline)] bg-[color:var(--color-paper)]/95 backdrop-blur">
          <div className="mx-auto max-w-[1320px] px-5 py-4 md:px-10">
            <SearchBar
              variant="compact"
              defaultQuery={query}
              defaultLocation={filters.province ?? ""}
              professionOptions={professions}
            />
          </div>
        </div>

        <div className="mx-auto max-w-[1320px] px-5 md:px-10">
          {/* Masthead  Fraunces hero number with chevron motif bleed */}
          <header className="relative overflow-hidden border-b-2 border-[color:var(--color-ink)] py-10 md:py-14">
            <SAChevron
              variant="signature"
              className="pointer-events-none absolute -right-24 -top-12 size-[420px] opacity-[0.06]"
            />
            <div className="relative">
              <div className="flex items-center gap-2 text-[0.72rem] uppercase tracking-[0.28em] text-[color:var(--color-brand-strong)]">
                <SAChevron variant="mark" className="size-3" />
                Talent register · live
              </div>
              <h1 className="mt-3 text-balance font-display text-[clamp(2rem,5.5vw,4.2rem)] leading-[1.05] tracking-[-0.02em]">
                <span className="tabular text-[color:var(--color-accent)]">
                  {nfmt.format(result.total)}
                </span>{" "}
                {/* "4 matches for chef in ..." reads correctly for any count
                    and any term; the old "4 chef in ..." did not. */}
                <span className="italic font-light text-[color:var(--color-ink-soft)]">
                  {result.total === 1 ? "match for" : "matches for"}
                </span>{" "}
                <span className="text-[color:var(--color-ink)]">
                  {inferredRole.toLowerCase()}
                </span>{" "}
                <span className="italic font-light text-[color:var(--color-ink-soft)]">
                  in
                </span>{" "}
                <span className="text-[color:var(--color-brand-strong)]">
                  {locationLabel}
                </span>
              </h1>
              <p className="mt-3 max-w-2xl text-[color:var(--color-ink-soft)]">
                Ranked by skill match, status freshness and completeness. Stale
                statuses fall to the bottom, honestly.
              </p>

              {/* Phase 9.14.x  citizen split when the highlight toggle is on. */}
              {showCitizenSplit && (
                <p
                  className="mt-3 inline-flex flex-wrap items-baseline gap-2 rounded-[var(--radius-pill)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] px-3 py-1.5 text-xs text-[color:var(--color-ink-soft)]"
                  aria-label="South African citizen split"
                >
                  <span className="font-medium text-[color:var(--color-ink)]">
                    {nfmt.format(citizenCount)} SA citizens shown first
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    then {nfmt.format(otherCount)} from other nationalities
                  </span>
                </p>
              )}
            </div>
          </header>

          <div className="grid grid-cols-1 gap-10 py-6 md:grid-cols-[260px_1fr] md:gap-12 md:py-10">
            <SearchFilters defaultFilters={filters} query={query} />

            <MaybeInviteProvider
              viewer={inviteViewer}
              vacancies={pickerVacancies}
            >
            <section aria-label="Talent roster">
              {showJobSeekerHint && (
                <aside
                  aria-labelledby="job-hunt-hint-h"
                  className="mb-6 rounded-[var(--radius-md)] border-2 border-[color:var(--color-ink)] bg-[color:var(--color-surface)] p-5 md:p-6"
                >
                  <p className="text-[0.7rem] uppercase tracking-[0.22em] text-[color:var(--color-brand-strong)]">
                    {t("jobHunt.eyebrow")}
                  </p>
                  <h2
                    id="job-hunt-hint-h"
                    className="mt-1 font-display text-2xl leading-snug"
                  >
                    {t("jobHunt.title")}
                  </h2>
                  <p className="mt-2 max-w-2xl text-sm text-[color:var(--color-ink-soft)]">
                    {t("jobHunt.body")}
                  </p>
                  <Link
                    href={
                      (viewer?.role === "seeker"
                        ? "/dashboard/profile"
                        : "/sign-up/seeker") as never
                    }
                    className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-pill)] bg-[color:var(--color-brand)] px-5 text-sm font-medium text-white hover:bg-[color:var(--color-brand-strong)]"
                  >
                    {viewer?.role === "seeker"
                      ? t("jobHunt.ctaSignedIn")
                      : t("jobHunt.cta")}
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Link>
                </aside>
              )}
              {result.profiles.length === 0 ? (
                <EmptyState
                  title={t("states.empty")}
                  body={t("states.emptyBody")}
                  icon={<SearchX className="size-5" aria-hidden="true" />}
                />
              ) : (
                <>
                  <ol className="border-t border-[color:var(--color-hairline)]">
                    {result.profiles.map((p, i) => {
                      const prev = result.profiles[i - 1];
                      const isTransition =
                        showCitizenSplit && !!prev?.isCitizen && !p.isCitizen;
                      return (
                        <Fragment key={p.handle}>
                          {isTransition && (
                            <li
                              role="presentation"
                              className="my-2 flex items-center gap-3 px-1"
                            >
                              <span
                                aria-hidden="true"
                                className="h-px flex-1 bg-[color:var(--color-hairline)]"
                              />
                              <span className="rounded-[var(--radius-pill)] border border-[color:var(--color-hairline)] bg-[color:var(--color-paper)] px-3 py-1 text-[0.7rem] uppercase tracking-[0.18em] text-[color:var(--color-ink-soft)]">
                                {nfmt.format(otherCount)} from other nationalities below
                              </span>
                              <span
                                aria-hidden="true"
                                className="h-px flex-1 bg-[color:var(--color-hairline)]"
                              />
                            </li>
                          )}
                          <li>
                            <TalentRosterItem
                              profile={p}
                              locale={locale}
                              highlightCitizen={filters.highlightCitizens}
                              verificationVisible={verificationVisible}
                              trailingAction={renderInviteSlot(p.handle, p.displayName, inviteCtx)}
                              // Phase 29.4  selection checkbox for the
                              // invite funnel (absent for seeker/gov/admin
                              // viewers  the provider isn't rendered).
                              leadingSelect={
                                inviteViewer ? (
                                  <SelectCandidateCheckbox
                                    handle={p.handle}
                                    displayName={p.displayName}
                                  />
                                ) : null
                              }
                            />
                          </li>
                        </Fragment>
                      );
                    })}
                  </ol>

                  {/* Honest end-state: say exactly which rows these are,
                      and give real links to the rest. */}
                  <nav
                    aria-label={t("pagination.label")}
                    className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-dashed border-[color:var(--color-hairline)] pt-4 text-sm text-[color:var(--color-ink-soft)]"
                  >
                    <p>
                      {pageCount > 1
                        ? t("pagination.range", {
                            from: firstShown,
                            to: lastShown,
                            total: result.total,
                          })
                        : t("pagination.all", { count: result.profiles.length })}
                    </p>
                    {pageCount > 1 && (
                      <div className="flex items-center gap-2">
                        {page > 1 && (
                          <Link
                            href={pageHref(page - 1) as never}
                            rel="prev"
                            className="inline-flex min-h-11 items-center rounded-[var(--radius-pill)] border border-[color:var(--color-brand)] px-4 text-sm font-medium text-[color:var(--color-brand)] hover:bg-[color:var(--color-brand-tint)]"
                          >
                            {t("pagination.previous")}
                          </Link>
                        )}
                        <span className="tabular px-1 text-xs">
                          {t("pagination.page", { page, pages: pageCount })}
                        </span>
                        {page < pageCount && (
                          <Link
                            href={pageHref(page + 1) as never}
                            rel="next"
                            className="inline-flex min-h-11 items-center rounded-[var(--radius-pill)] bg-[color:var(--color-brand)] px-5 text-sm font-medium text-white hover:bg-[color:var(--color-brand-strong)]"
                          >
                            {t("pagination.next", {
                              count: Math.min(
                                PAGE_SIZE,
                                result.total - lastShown,
                              ),
                            })}
                          </Link>
                        )}
                      </div>
                    )}
                  </nav>
                </>
              )}
            </section>
            </MaybeInviteProvider>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

/**
 * Phase 13.8  decide whether to inject the per-row Invite button for
 * the current result row. Returns the island when the viewer is an
 * eligible employer (verified org) AND the row's profile id was
 * resolved from the handle index; returns null otherwise.
 *
 * The verified-org gate already ran in the page body; this helper is
 * just the per-row plumbing. A missing handle in the id map (only
 * possible if profiles drift between the search read and the id
 * lookup) silently degrades to "no button"  honest end-state, never
 * a broken affordance.
 */
/**
 * Phase 29.4  wraps the roster in the invite-funnel provider (checkbox
 * context + floating bar + dialog) for viewers the funnel applies to.
 * Seeker / gov / admin viewers get the bare section  no selection UI
 * exists for them at all (hide-not-disable).
 */
function MaybeInviteProvider({
  viewer,
  vacancies,
  children,
}: {
  viewer: SearchInviteViewer | null;
  vacancies: InviteFromSearchVacancy[];
  children: React.ReactNode;
}) {
  if (!viewer) return <>{children}</>;
  return (
    <SearchInviteProvider viewer={viewer} vacancies={vacancies}>
      {children}
    </SearchInviteProvider>
  );
}

function renderInviteSlot(
  handle: string,
  displayName: string,
  ctx: {
    vacancies: OpenVacancyOption[];
    profileIdByHandle: Map<string, string>;
    activeInvitations: Map<string, Set<string>>;
  } | null,
) {
  if (!ctx) return null;
  const profileId = ctx.profileIdByHandle.get(handle);
  if (!profileId) return null;
  const alreadyInvitedVacancyIds = Array.from(
    ctx.activeInvitations.get(profileId) ?? new Set<string>(),
  );
  return (
    <InviteFromSearchButton
      profileId={profileId}
      profileDisplayName={displayName}
      vacancies={ctx.vacancies.map((v) => ({
        id: v.id,
        title: v.title,
        // Phase 13.9  pre-format the location label server-side so
        // the picker shows "Any province  Remote / Hybrid" for
        // null-province vacancies + the conventional province label
        // for scoped ones. Empty string for city since /search
        // doesn't ship city scope on the open-vacancy summary.
        // Phase 29.4  drafts are listed too, labelled honestly.
        locationLabel:
          formatVacancyLocation({
            provinceSlug: v.provinceSlug,
            citySlug: null,
            workAvailability: v.workAvailability,
          }) + (v.status === "draft" ? "  ·  Draft" : ""),
      }))}
      alreadyInvitedVacancyIds={alreadyInvitedVacancyIds}
    />
  );
}
