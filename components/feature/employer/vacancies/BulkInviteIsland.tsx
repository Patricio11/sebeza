"use client";

/**
 * Phase 9.8.4  Client island for the match-page bulk-invite flow.
 * Phase 9.19 Tier 2  client-side filter chips, sort dropdown, and
 * per-(org, vacancy) shortlist toggle, all layered on top of the same
 * selection / bulk-invite state.
 *
 * Server-rendered `<TalentRosterItem>` rows are passed through `items`
 * as React nodes  the island never re-renders the row markup, only
 * the checkbox + selection state + sticky action bar + confirmation
 * modal + (Phase 9.19) the filter / sort / view-toggle chrome and the
 * per-row bookmark button. Keeps the existing Phase 5 redaction (the
 * row's structure) 100% server-rendered while the interactive shell
 * is the only client code that ships.
 *
 * Mobile-first: the confirmation modal renders as a bottom-sheet on
 * phones (anchored to the screen bottom, full-width, generous tap
 * targets) and as a centred modal on `md+`. The chrome strip wraps
 * cleanly at 360px wide.
 *
 * Viewer role: caller passes `canInvite=false`; the island renders
 * the rows without checkboxes or the bulk bar  Viewers can still
 * browse the redacted talent pool, browse the shortlist view, change
 * sort / filter chips. They just can't initiate invites or toggle
 * shortlist membership.
 */

import { useMemo, useState, useTransition, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { useRouter } from "@/i18n/navigation";

import { bulkInviteToVacancy } from "@/lib/employer/invitations";
import { Button } from "@/components/ui/Button";
import {
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  Send,
  X,
} from "lucide-react";
import type { WorkAvailabilityKind } from "@/lib/mock/types";

/**
 * Phase 9.19 D4  the client-side filter chips refine the
 * SEARCH_LIMIT-capped already-fetched list. They do NOT re-run the
 * matcher with tighter filters. See the docs/PHASE_9_19_PLAN.md
 * decision text for why.
 */
const WORK_AVAILABILITY_CHIPS: ReadonlyArray<{
  value: WorkAvailabilityKind;
}> = [
  { value: "full_time" },
  { value: "part_time" },
  { value: "contract" },
  { value: "casual" },
  { value: "remote" },
  { value: "hybrid" },
];

const YEARS_QUICKPICKS: ReadonlyArray<{ value: number }> = [
  { value: 5 },
  { value: 8 },
];

type SortKey = "best" | "freshest" | "complete" | "citizens";

const SORT_OPTIONS: ReadonlyArray<{ value: SortKey }> = [
  { value: "best" },
  { value: "freshest" },
  { value: "complete" },
  { value: "citizens" },
];

type ViewMode = "all" | "shortlist";

export interface BulkInviteItem {
  profileId: string;
  handle: string;
  displayName: string;
  /** True iff this profile is already on this vacancy's invitation
   *  list (any state). The row stays visible but the checkbox is
   *  disabled + the row carries a soft "Already invited" pill. */
  alreadyInvited: boolean;
  /**
   * Phase 9.19  current shortlist membership for this (vacancy,
   * profile). Toggled optimistically client-side, then persisted via
   * the add/remove server actions. Stays in sync after the next
   * `router.refresh()`.
   */
  shortlisted: boolean;
  /**
   * 2026-12-06  "close" rows sit just outside the exact match set
   * (right profession at another level, or another profession with
   * enough of the required skills). They render in their own section
   * under the exact list and are NEVER picked by "Select all" or
   * "Select top N": inviting one is always a deliberate, per-row tick.
   */
  tier?: "close";
  /**
   * Phase 9.19  the candidate metadata the client island reads to
   * apply chips + sort without re-rendering the server row. Doesn't
   * widen the public surface; mirrors fields already visible in the
   * `TalentRosterItem` output.
   */
  meta: {
    workAvailability: WorkAvailabilityKind[];
    yearsExperience: number | null;
    isCitizen: boolean;
    /** ISO timestamp  freshness sort key. */
    statusConfirmedAt: string;
    completeness: number;
  };
  /** The pre-rendered server component output (TalentRosterItem +
   *  the per-row CTAs). Passed as a node so the redaction surface
   *  stays server-rendered. */
  row: ReactNode;
}

export interface BulkInviteIslandProps {
  vacancyId: string;
  vacancyTitle: string;
  canInvite: boolean;
  /**
   * Phase 29.1  the vacancy's optional headcount. NULL = unspecified
   * (no seat framing anywhere). When set, the eligibility strip shows
   * honest seat context and offers "Select top N"  a convenience that
   * fills the selection with the N best-ranked eligible rows; sending
   * still happens through the explicit, consent-gated confirm modal.
   */
  /** G1/G2  the live fill state, not just the target. The old
   *  `positions` prop echoed the form field, so it still said "3
   *  positions to fill" after two people had accepted. */
  fill?: import("@/lib/employer/vacancy-fill").FillState | null;
  items: BulkInviteItem[];
  /** Server-rendered heading shown above the close-match rows. */
  closeHeader?: ReactNode;
  /** Server-rendered note shown in place of the exact list when the
   *  vacancy has close matches but no exact ones. */
  noExactNote?: ReactNode;
  /**
   * Phase 9.19 Tier 2  add/remove the (vacancy, profile) pair from
   * the shortlist. Server actions threaded through from the page so
   * the island stays decoupled from `lib/employer/vacancy-shortlists`.
   */
  addToShortlistAction: (
    profileId: string,
  ) => Promise<{ ok: true } | { ok: false; message: string }>;
  removeFromShortlistAction: (
    profileId: string,
  ) => Promise<{ ok: true } | { ok: false; message: string }>;
}

interface ResultBanner {
  invited: number;
  skipped: number;
}

export function BulkInviteIsland({
  vacancyId,
  vacancyTitle,
  canInvite,
  fill = null,
  items,
  closeHeader,
  noExactNote,
  addToShortlistAction,
  removeFromShortlistAction,
}: BulkInviteIslandProps) {
  const t = useTranslations("employerVacancies.match.invite");
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [modalOpen, setModalOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [banner, setBanner] = useState<ResultBanner | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Phase 9.19 Tier 2  filter / sort / view state. All client-side
  // (D4): chips refine the already-fetched list, never re-run the
  // matcher. Sort is local re-ordering of the same set.
  const [availabilityFilter, setAvailabilityFilter] = useState<
    Set<WorkAvailabilityKind>
  >(new Set());
  const [yearsFilter, setYearsFilter] = useState<number | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>("best");
  const [viewMode, setViewMode] = useState<ViewMode>("all");
  /** Local mirror of each item's shortlist state. Server actions write
   *  through `router.refresh()`, but we flip this optimistically so the
   *  UI is responsive on a 3G link  the spinner inside `pending`
   *  covers the round-trip. */
  const [shortlistOverrides, setShortlistOverrides] = useState<
    Map<string, boolean>
  >(new Map());
  const [shortlistPending, setShortlistPending] = useState<Set<string>>(
    new Set(),
  );

  /**
   * Phase 9.19 Tier 3 D6  optional 200-char personal note attached
   * to the next bulk-invite call. Lives in the modal's textarea; gets
   * cleared (along with selection) after a successful send.
   */
  const [personalNote, setPersonalNote] = useState<string>("");

  function isShortlisted(item: BulkInviteItem): boolean {
    return shortlistOverrides.get(item.profileId) ?? item.shortlisted;
  }

  // Phase 9.19  apply chip filters then sort. `displayItems` is what
  // the rest of the island renders against (eligibility counts, select-
  // all set, the rendered `<ol>`). Selection state survives filtering;
  // a row that gets filtered out stays selected so the user can flip
  // the chip back without losing their picks.
  const displayItems = useMemo(() => {
    const inShortlistView = viewMode === "shortlist";
    const filtered = items.filter((it) => {
      if (inShortlistView && !isShortlisted(it)) return false;
      if (availabilityFilter.size > 0) {
        const intersects = it.meta.workAvailability.some((k) =>
          availabilityFilter.has(k),
        );
        if (!intersects) return false;
      }
      if (yearsFilter !== null) {
        if (
          it.meta.yearsExperience === null ||
          it.meta.yearsExperience < yearsFilter
        ) {
          return false;
        }
      }
      return true;
    });
    if (sortKey === "best") return filtered;
    const sorted = [...filtered];
    if (sortKey === "freshest") {
      sorted.sort(
        (a, b) =>
          new Date(b.meta.statusConfirmedAt).valueOf() -
          new Date(a.meta.statusConfirmedAt).valueOf(),
      );
    } else if (sortKey === "complete") {
      sorted.sort((a, b) => b.meta.completeness - a.meta.completeness);
    } else if (sortKey === "citizens") {
      // Stable two-key sort: SA citizens first, then keep server order
      // (which already encodes the ranked score) within each bucket.
      const indexOf = new Map(items.map((it, idx) => [it.profileId, idx]));
      sorted.sort((a, b) => {
        if (a.meta.isCitizen !== b.meta.isCitizen) {
          return a.meta.isCitizen ? -1 : 1;
        }
        return (indexOf.get(a.profileId) ?? 0) - (indexOf.get(b.profileId) ?? 0);
      });
    }
    return sorted;
    // isShortlisted depends on shortlistOverrides; including the map in
    // the deps array re-computes on every toggle without going through
    // a stale closure.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    items,
    availabilityFilter,
    yearsFilter,
    sortKey,
    viewMode,
    shortlistOverrides,
  ]);

  const shortlistCount = items.filter(isShortlisted).length;
  // Exact rows drive every bulk affordance; close rows are per-row only.
  const exactDisplayed = displayItems.filter((i) => i.tier !== "close");
  const closeDisplayed = displayItems.filter((i) => i.tier === "close");
  const hasExactItems = items.some((i) => i.tier !== "close");
  const eligibleDisplayed = exactDisplayed.filter(
    (i) => !i.alreadyInvited,
  ).length;

  function toggle(profileId: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(profileId)) next.delete(profileId);
      else next.add(profileId);
      return next;
    });
  }

  function selectAll() {
    setSelected(
      new Set(
        exactDisplayed
          .filter((i) => !i.alreadyInvited)
          .map((i) => i.profileId),
      ),
    );
  }
  /** Phase 29.2  fill the selection with the top N eligible rows in the
   *  CURRENT view order (so "best match" honours the ranking, and an
   *  active sort/filter honours what the employer is looking at). */
  function selectTopN(n: number) {
    setSelected(
      new Set(
        exactDisplayed
          .filter((i) => !i.alreadyInvited)
          .slice(0, n)
          .map((i) => i.profileId),
      ),
    );
  }
  function clearSelection() {
    setSelected(new Set());
  }

  function toggleAvailability(kind: WorkAvailabilityKind) {
    setAvailabilityFilter((prev) => {
      const next = new Set(prev);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      return next;
    });
  }
  function clearAllFilters() {
    setAvailabilityFilter(new Set());
    setYearsFilter(null);
  }

  function toggleShortlist(item: BulkInviteItem) {
    if (!canInvite) return;
    const current = isShortlisted(item);
    setShortlistOverrides((prev) => {
      const next = new Map(prev);
      next.set(item.profileId, !current);
      return next;
    });
    setShortlistPending((prev) => {
      const next = new Set(prev);
      next.add(item.profileId);
      return next;
    });
    startTransition(async () => {
      const res = current
        ? await removeFromShortlistAction(item.profileId)
        : await addToShortlistAction(item.profileId);
      setShortlistPending((prev) => {
        const next = new Set(prev);
        next.delete(item.profileId);
        return next;
      });
      if (!res.ok) {
        // Roll back the optimistic flip + surface the message.
        setShortlistOverrides((prev) => {
          const next = new Map(prev);
          next.set(item.profileId, current);
          return next;
        });
        setError(res.message);
        return;
      }
      router.refresh();
    });
  }

  function onConfirm() {
    setError(null);
    const profileIds = Array.from(selected);
    if (profileIds.length === 0) {
      setModalOpen(false);
      return;
    }
    const note = personalNote.trim();
    startTransition(async () => {
      const res = await bulkInviteToVacancy({
        vacancyId,
        profileIds,
        ...(note.length > 0 ? { personalNote: note } : {}),
      });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setBanner({ invited: res.invited, skipped: res.skipped });
      setSelected(new Set());
      setPersonalNote("");
      setModalOpen(false);
      router.refresh();
    });
  }

  function renderRow(it: BulkInviteItem) {
    const isSelected = selected.has(it.profileId);
    const shortlisted = isShortlisted(it);
    const shortlistBusy = shortlistPending.has(it.profileId);
    return (
      <li key={it.profileId} className="relative">
        {canInvite && (
          <div className="absolute left-3 top-5 z-[1] md:top-7">
            {it.alreadyInvited ? (
              <span
                className="rounded-[var(--radius-pill)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface-sunk)] px-2 py-0.5 text-[0.6rem] uppercase tracking-[0.18em] text-[color:var(--color-ink-soft)]"
                title={t("alreadyInvited")}
              >
                Invited
              </span>
            ) : (
              // Row-select pattern  no visible label (the row text
              // beside this is the implicit label). Deliberately uses
              // a bare <input> instead of <Checkbox> because the
              // outer 44px tap-target wrapper IS the click surface,
              // and a visible label would duplicate the row name.
              // aria-label provides screen-reader text.
              <label className="flex size-11 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] hover:bg-[color:var(--color-surface)]">
                <input
                  type="checkbox"
                  checked={isSelected}
                  onChange={() => toggle(it.profileId)}
                  disabled={pending}
                  aria-label={`Select ${it.displayName} for bulk invite`}
                  className="size-5 cursor-pointer accent-[color:var(--color-ink)]"
                />
              </label>
            )}
          </div>
        )}
        {/* Phase 9.19 Tier 2  per-row shortlist toggle. Only
            rendered when the caller can edit the vacancy; Viewers
            see the rows but can't change shortlist membership. */}
        {canInvite && (
          <div className="absolute right-3 top-5 z-[1] md:top-7">
            <button
              type="button"
              onClick={() => toggleShortlist(it)}
              disabled={shortlistBusy}
              aria-pressed={shortlisted}
              aria-label={
                shortlisted
                  ? `Remove ${it.displayName} from shortlist`
                  : `Save ${it.displayName} to shortlist`
              }
              title={
                shortlisted ? t("shortlistRemove") : t("shortlistAdd")
              }
              className={
                "flex size-11 items-center justify-center rounded-[var(--radius-sm)] transition-colors disabled:opacity-50 " +
                (shortlisted
                  ? "text-[color:var(--color-brand-strong)] hover:bg-[color:var(--color-brand-tint)]"
                  : "text-[color:var(--color-ink-soft)] hover:bg-[color:var(--color-surface)] hover:text-[color:var(--color-ink)]")
              }
            >
              {shortlisted ? (
                <BookmarkCheck className="size-5" aria-hidden="true" />
              ) : (
                <Bookmark className="size-5" aria-hidden="true" />
              )}
            </button>
          </div>
        )}
        <div className={canInvite ? "pl-14 pr-14 md:pl-16 md:pr-16" : ""}>
          {it.row}
        </div>
      </li>
    );
  }

  const selectedCount = selected.size;
  const filtersActive = availabilityFilter.size > 0 || yearsFilter !== null;

  return (
    <div className="relative">
      {/* Soft summary banner  appears after a successful bulk-invite.
          Per D5: shows counts only, never per-seeker reason. */}
      {banner && (
        <div
          role="status"
          aria-live="polite"
          className="mb-6 flex flex-wrap items-start gap-3 rounded-[var(--radius-md)] border-2 border-[color:var(--color-brand-strong)] bg-[color:var(--color-brand-tint)] p-4"
        >
          <CheckCircle2
            className="mt-0.5 size-5 shrink-0 text-[color:var(--color-brand-strong)]"
            aria-hidden="true"
          />
          <div className="flex-1 text-sm">
            <p className="font-display text-base text-[color:var(--color-ink)]">
              {banner.invited === 0
                ? t("bannerNone", { skipped: banner.skipped })
                : banner.skipped > 0
                  ? t("bannerSentSkipped", { invited: banner.invited, skipped: banner.skipped })
                  : t("bannerSent", { invited: banner.invited })}
            </p>
            {banner.skipped > 0 && (
              <p className="mt-1 text-xs text-[color:var(--color-ink-soft)]">
                {t("bannerSkippedNote")}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="rounded-[var(--radius-pill)] p-1 text-[color:var(--color-ink-soft)] hover:text-[color:var(--color-ink)]"
            aria-label={t("dismiss")}
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Phase 9.19 Tier 2  view toggle (All / Shortlist), filter chips
          (work mode + years quick-pick), sort dropdown. Wraps cleanly
          at 360px. The toolbar lives above the select-all strip so the
          filter/sort feels like list-shaping and the select feels like
          list-action. */}
      <div className="mb-3 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label={t("viewLabel")}
            className="inline-flex rounded-[var(--radius-pill)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] p-0.5 text-xs"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "all"}
              onClick={() => setViewMode("all")}
              className={
                "rounded-[var(--radius-pill)] px-3 py-1.5 transition-colors " +
                (viewMode === "all"
                  ? "bg-[color:var(--color-ink)] text-[color:var(--color-paper)]"
                  : "text-[color:var(--color-ink-soft)] hover:text-[color:var(--color-ink)]")
              }
            >
              {t("viewAll", { count: items.filter((i) => i.tier !== "close").length })}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "shortlist"}
              onClick={() => setViewMode("shortlist")}
              className={
                "rounded-[var(--radius-pill)] px-3 py-1.5 transition-colors " +
                (viewMode === "shortlist"
                  ? "bg-[color:var(--color-ink)] text-[color:var(--color-paper)]"
                  : "text-[color:var(--color-ink-soft)] hover:text-[color:var(--color-ink)]")
              }
            >
              {t("viewShortlist", { count: shortlistCount })}
            </button>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-[color:var(--color-ink-soft)]">
            {t("sort")}
            <CustomSelect
              variant="compact"
              ariaLabel={t("sortLabel")}
              value={sortKey}
              onChange={(v) => setSortKey(v as SortKey)}
              options={SORT_OPTIONS.map((opt) => ({ value: opt.value, label: t(`sort${opt.value[0]!.toUpperCase()}${opt.value.slice(1)}`) }))}
            />
          </label>
        </div>

        {/* Chip strip. "All" clears every chip filter; the rest are
            independent toggles. The strip is wrap-friendly on a 360px
            viewport. */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={clearAllFilters}
            aria-pressed={!filtersActive}
            className={
              "rounded-[var(--radius-pill)] border px-3 py-1 text-xs transition-colors " +
              (!filtersActive
                ? "border-[color:var(--color-ink)] bg-[color:var(--color-ink)] text-[color:var(--color-paper)]"
                : "border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] text-[color:var(--color-ink-soft)] hover:border-[color:var(--color-ink)] hover:text-[color:var(--color-ink)]")
            }
          >
            {t("chipAll")}
          </button>
          {WORK_AVAILABILITY_CHIPS.map((chip) => {
            const on = availabilityFilter.has(chip.value);
            return (
              <button
                key={chip.value}
                type="button"
                onClick={() => toggleAvailability(chip.value)}
                aria-pressed={on}
                className={
                  "rounded-[var(--radius-pill)] border px-3 py-1 text-xs transition-colors " +
                  (on
                    ? "border-[color:var(--color-brand)] bg-[color:var(--color-brand-tint)] text-[color:var(--color-brand-strong)]"
                    : "border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] text-[color:var(--color-ink)] hover:border-[color:var(--color-ink)]")
                }
              >
                {t(`chip${chip.value.split("_").map((w) => w[0]!.toUpperCase() + w.slice(1)).join("")}`)}
              </button>
            );
          })}
          <span
            aria-hidden="true"
            className="mx-1 h-4 w-px self-center bg-[color:var(--color-hairline)]"
          />
          {YEARS_QUICKPICKS.map((pick) => {
            const on = yearsFilter === pick.value;
            return (
              <button
                key={pick.value}
                type="button"
                onClick={() => setYearsFilter(on ? null : pick.value)}
                aria-pressed={on}
                className={
                  "rounded-[var(--radius-pill)] border px-3 py-1 text-xs transition-colors " +
                  (on
                    ? "border-[color:var(--color-accent)] bg-[color:var(--color-accent)]/10 text-[color:var(--color-accent)]"
                    : "border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] text-[color:var(--color-ink)] hover:border-[color:var(--color-ink)]")
                }
              >
                {t("yearsChip", { years: pick.value })}
              </button>
            );
          })}
        </div>
      </div>

      {/* Select-all toggle (top of list)  only when at least one
          unselected, not-already-invited row exists in the current
          (post-filter) view. */}
      {canInvite && eligibleDisplayed > 0 && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[color:var(--color-ink-soft)]">
            <span>
              {selectedCount === 0
                ? t("eligible", { count: eligibleDisplayed })
                : t("selectedOf", { selected: selectedCount, eligible: eligibleDisplayed })}
              {/* G9  a soft warning when the selection runs well past
                  the seats left. Never a block: inviting more people
                  than seats is often deliberate, since some will decline
                  and some will go quiet. Doing it unknowingly is the
                  only part worth flagging. */}
              {fill?.remaining != null &&
                fill.remaining > 0 &&
                selectedCount > fill.remaining * 3 && (
                  <span className="ml-1 text-[color:var(--color-ink)]">
                    {t("overSelect", { selected: selectedCount, remaining: fill.remaining })}
                  </span>
                )}
              {/* Honest seat context, and it counts DOWN: a label that
                  ignores who already accepted is worse than no label,
                  because it quietly invites over-inviting. */}
              {fill?.positions != null && (
                <span className="ml-1">
                  ·{" "}
                  {fill.isShort
                    ? t("seatsShort", { remaining: fill.remaining ?? 0 })
                    : fill.isOver
                      ? t("seatsOver", { positions: fill.positions, filled: fill.filled })
                      : t("seatsCovered")}
                </span>
              )}
            </span>
            <div className="flex gap-3">
              {/* Phase 29.2  fill the selection with the top N by the
                  current view order. Convenience only, the send still
                  goes through the explicit confirm modal. */}
              {/* G3  selects what is still NEEDED, not the original
                  target. Picking 5 again when 4 have accepted is how
                  people get invited to a role that is already gone. */}
              {fill?.remaining != null &&
                fill.remaining > 0 &&
                fill.remaining < eligibleDisplayed && (
                  <button
                    type="button"
                    onClick={() => selectTopN(fill.remaining as number)}
                    className="rounded-[var(--radius-pill)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] px-2.5 py-1 hover:border-[color:var(--color-ink)] hover:text-[color:var(--color-ink)]"
                  >
                    {t("selectTop", { count: fill.remaining })}
                  </button>
                )}
              <button
                type="button"
                onClick={selectAll}
                className="rounded-[var(--radius-pill)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] px-2.5 py-1 hover:border-[color:var(--color-ink)] hover:text-[color:var(--color-ink)]"
              >
                {t("selectAll")}
              </button>
              {selectedCount > 0 && (
                <button
                  type="button"
                  onClick={clearSelection}
                  className="rounded-[var(--radius-pill)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] px-2.5 py-1 hover:border-[color:var(--color-ink)] hover:text-[color:var(--color-ink)]"
                >
                  {t("clear")}
                </button>
              )}
            </div>
          </div>
        )}

      {/* Empty-state for filtered view  preserves selection state so
          flipping the chip off restores everything. */}
      {displayItems.length === 0 && items.length > 0 && (
        <div className="mb-6 rounded-[var(--radius-sm)] border border-dashed border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] px-4 py-6 text-center text-sm text-[color:var(--color-ink-soft)]">
          {viewMode === "shortlist" ? (
            <>
              <strong>{t("emptyShortlist")}</strong> {t("emptyShortlistSub")}
            </>
          ) : (
            <>
              <strong>{t("emptyFiltered")}</strong>{" "}
              <button
                type="button"
                onClick={clearAllFilters}
                className="underline underline-offset-2 hover:text-[color:var(--color-ink)]"
              >
                {t("clearFilters")}
              </button>
            </>
          )}
        </div>
      )}

      {!hasExactItems && noExactNote}
      {exactDisplayed.length > 0 && (
        <ol className="border-t border-[color:var(--color-hairline)]">
          {exactDisplayed.map(renderRow)}
        </ol>
      )}

      {closeDisplayed.length > 0 && (
        <section className="mt-10">
          {closeHeader}
          <ol className="border-t border-[color:var(--color-hairline)]">
            {closeDisplayed.map(renderRow)}
          </ol>
        </section>
      )}

      {/* Sticky bulk-action bar  visible when ≥1 selected, hidden in
          Viewer mode (which never sees checkboxes). Bottom-anchored on
          all viewports because the candidate list is long; thumb-
          reachable on phones. */}
      {canInvite && selectedCount > 0 && (
        <div className="sticky bottom-3 z-20 mt-6 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border-2 border-[color:var(--color-ink)] bg-[color:var(--color-paper)] p-4 shadow-lg">
          <div className="text-sm">
            <span className="font-display text-base text-[color:var(--color-ink)]">
              {selectedCount} selected
            </span>
            <span className="ml-2 text-[color:var(--color-ink-soft)]">
              for &ldquo;{vacancyTitle}&rdquo;
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={clearSelection}
              disabled={pending}
            >
              Clear
            </Button>
            <Button
              type="button"
              variant="primary"
              size="md"
              onClick={() => {
                setError(null);
                setModalOpen(true);
              }}
              disabled={pending}
            >
              <Send className="size-4" aria-hidden="true" />
              {t("inviteCta")}
            </Button>
          </div>
        </div>
      )}

      {/* Confirmation modal  bottom-sheet on mobile, centred on md+.
          Backdrop click + Esc close. */}
      {modalOpen && (
        <BulkInviteModal
          vacancyTitle={vacancyTitle}
          selectedCount={selectedCount}
          error={error}
          pending={pending}
          personalNote={personalNote}
          onPersonalNoteChange={setPersonalNote}
          onCancel={() => setModalOpen(false)}
          onConfirm={onConfirm}
        />
      )}
    </div>
  );
}

interface ModalProps {
  vacancyTitle: string;
  selectedCount: number;
  error: string | null;
  pending: boolean;
  personalNote: string;
  onPersonalNoteChange: (value: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}

const PERSONAL_NOTE_MAX = 200;

function BulkInviteModal({
  vacancyTitle,
  selectedCount,
  error,
  pending,
  personalNote,
  onPersonalNoteChange,
  onCancel,
  onConfirm,
}: ModalProps) {
  const t = useTranslations("employerVacancies.match.invite");
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-invite-h"
      className="fixed inset-0 z-30 flex items-end justify-center bg-[color:var(--color-ink)]/40 md:items-center"
      onClick={(e) => {
        if (e.target === e.currentTarget && !pending) onCancel();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !pending) onCancel();
      }}
    >
      <div className="w-full max-w-lg rounded-t-[var(--radius-md)] border-2 border-[color:var(--color-ink)] bg-[color:var(--color-paper)] p-5 shadow-xl md:rounded-[var(--radius-md)] md:p-7">
        <div className="mb-3 flex items-start justify-between gap-3">
          <h3
            id="bulk-invite-h"
            className="font-display text-xl text-[color:var(--color-ink)]"
          >
            {t("modalTitle", { count: selectedCount })}
          </h3>
          <button
            type="button"
            onClick={onCancel}
            disabled={pending}
            aria-label={t("close")}
            className="rounded-[var(--radius-pill)] p-1 text-[color:var(--color-ink-soft)] hover:text-[color:var(--color-ink)]"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        <p className="text-sm text-[color:var(--color-ink-soft)]">
          {t("modalLead", { vacancyTitle })}
        </p>

        <ul className="mt-4 space-y-1.5 text-xs text-[color:var(--color-ink-soft)]">
          <li>{t("rule1")}</li>
          <li>{t("rule2")}</li>
          <li>{t("rule3")}</li>
        </ul>

        {/* Phase 9.19 D6  optional personal note. Same 200-char cap +
            PII-flag pattern as the Phase 9.17 seeker-invite note. The
            note is the SAME across every invite in this batch (the modal
            is the batch boundary); per-seeker personalisation belongs in
            the dossier-DM flow that lands later. */}
        <div className="mt-5">
          <label
            htmlFor="bulk-invite-note"
            className="flex items-baseline justify-between text-[0.72rem] uppercase tracking-[0.22em] text-[color:var(--color-ink)]"
          >
            <span>
              {t("noteLabel")}
              <span className="ml-1 text-[color:var(--color-ink-soft)]">
                {t("noteOptional")}
              </span>
            </span>
            <span
              className={
                "text-[0.65rem] tracking-normal " +
                (personalNote.length > PERSONAL_NOTE_MAX
                  ? "text-[color:var(--color-danger)]"
                  : "text-[color:var(--color-ink-soft)]")
              }
              aria-live="polite"
            >
              {personalNote.length} / {PERSONAL_NOTE_MAX}
            </span>
          </label>
          <textarea
            id="bulk-invite-note"
            value={personalNote}
            onChange={(e) => onPersonalNoteChange(e.target.value)}
            disabled={pending}
            maxLength={PERSONAL_NOTE_MAX}
            rows={3}
            placeholder={t("notePlaceholder")}
            className="mt-1.5 w-full rounded-[var(--radius-sm)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] p-3 text-sm text-[color:var(--color-ink)] outline-none transition-colors placeholder:text-[color:var(--color-ink-soft)] focus:border-[color:var(--color-ink)]"
          />
          <p className="mt-1.5 text-xs text-[color:var(--color-ink-soft)]">
            {t("noteHelp")}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-[var(--radius-sm)] border border-[color:var(--color-danger)] bg-[color:var(--color-danger)]/10 px-3 py-2 text-sm text-[color:var(--color-danger)]"
          >
            {error}
          </div>
        )}

        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <Button
            type="button"
            variant="secondary"
            size="md"
            onClick={onCancel}
            disabled={pending}
          >
            {t("cancel")}
          </Button>
          <Button
            type="button"
            variant="primary"
            size="lg"
            onClick={onConfirm}
            disabled={pending}
          >
            {pending ? t("sending") : t("send", { count: selectedCount })}
          </Button>
        </div>
      </div>
    </div>
  );
}
