"use client";

import { formatDateZA } from "@/lib/utils";

/**
 * Phase 9.15  Admin queue for the "Other" taxonomy suggestions.
 *
 * Lists pending profession + institution suggestions, grouped by kind.
 * For each, the admin can:
 *   - Promote: add the custom text to the canonical list (with optional
 *     spelling correction) + backfill any matching profile/academic rows
 *   - Merge into existing: pick an existing canonical entry to merge
 *     this into; the canonical comboxbox picker reuses the patterns
 *     from sign-up + search; backfill happens server-side
 *   - Reject: dismiss the suggestion. User data is NEVER mutated.
 *
 * Each action prompts inline (no modal) so the admin can review quickly.
 */

import { useState, useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/Button";
import { ComboboxField } from "@/components/ui/ComboboxField";
import {
  promoteTaxonomySuggestion,
  mergeTaxonomySuggestion,
  rejectTaxonomySuggestion,
  splitTaxonomySuggestion,
  type SuggestionRow,
} from "@/lib/taxonomy/suggestions";
import {
  AlertTriangle,
  CheckCircle2,
  GitMerge,
  PencilLine,
  Scissors,
  ShieldOff,
  Users,
} from "lucide-react";
import {
  hasProfessionSeparator,
  splitProfessionText,
} from "@/lib/taxonomy/profession-split";
import { guessProfessionParts } from "@/lib/taxonomy/profession-normalize";

/** Headline + up to three extra professions, same cap as the profile. */
const SPLIT_PARTS_MAX = 4;

interface CanonicalOption {
  value: string; // slug
  label: string;
}

interface Props {
  professionSuggestions: SuggestionRow[];
  institutionSuggestions: SuggestionRow[];
  /** Phase 9.22  organisation suggestions (kind='organisation'). */
  organisationSuggestions?: SuggestionRow[];
  /** Phase 10 follow-up  skill suggestions (kind='skill'). */
  skillSuggestions?: SuggestionRow[];
  /** Canonical professions for the merge-into picker. */
  canonicalProfessions: CanonicalOption[];
  /** Canonical institutions (non-pending, non-deleted) for the merge picker. */
  canonicalInstitutions: CanonicalOption[];
  /** Phase 9.22  picker-visible orgs for the org-merge picker. */
  canonicalOrganisations?: CanonicalOption[];
  /** Phase 10 follow-up  canonical skills for the skill-merge picker. */
  canonicalSkills?: CanonicalOption[];
}

export function TaxonomySuggestionsManager({
  professionSuggestions,
  institutionSuggestions,
  organisationSuggestions,
  skillSuggestions,
  canonicalProfessions,
  canonicalInstitutions,
  canonicalOrganisations,
  canonicalSkills,
}: Props) {
  return (
    <div className="space-y-10">
      <Section
        title="Profession suggestions"
        empty="No pending profession suggestions."
        rows={professionSuggestions}
        canonical={canonicalProfessions}
        kindLabel="profession"
      />
      {/* Phase 10 follow-up  skill queue. Same Promote / Merge / Reject
          lifecycle as profession; Promote inserts the entry into the
          skills table. The submitting seeker / employer re-adds the
          skill on their next profile / vacancy edit (no automatic
          backfill, non-canonical entries weren't persisted in the
          first place). */}
      <Section
        title="Skill suggestions"
        empty="No pending skill suggestions. When seekers or employers pick 'Other' on the skill multi-select, submissions land here."
        rows={skillSuggestions ?? []}
        canonical={canonicalSkills ?? []}
        kindLabel="skill"
      />
      <Section
        title="Institution suggestions"
        empty="No pending institution suggestions."
        rows={institutionSuggestions}
        canonical={canonicalInstitutions}
        kindLabel="institution"
      />
      {/* Phase 9.22  organisation queue. Same Promote / Merge / Reject
          lifecycle; the card shows the pending org's city + lets admin
          edit the city alongside the name during Promote. */}
      <Section
        title="Employer (organisation) suggestions"
        empty="No pending employer suggestions. When seekers pick 'Other' on the employer combobox, submissions land here."
        rows={organisationSuggestions ?? []}
        canonical={canonicalOrganisations ?? []}
        kindLabel="organisation"
      />
    </div>
  );
}

function Section({
  title,
  empty,
  rows,
  canonical,
  kindLabel,
}: {
  title: string;
  empty: string;
  rows: SuggestionRow[];
  canonical: CanonicalOption[];
  kindLabel: string;
}) {
  return (
    <section>
      <header className="mb-3 flex items-baseline justify-between border-b-2 border-[color:var(--color-ink)] pb-2">
        <h2 className="font-display text-2xl">{title}</h2>
        <span className="text-xs text-[color:var(--color-ink-soft)]">
          {rows.length} pending
        </span>
      </header>
      {rows.length === 0 ? (
        <p className="rounded-[var(--radius-sm)] border border-dashed border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] px-4 py-3 text-sm italic text-[color:var(--color-ink-soft)]">
          {empty}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((row) => (
            <li key={row.id}>
              <SuggestionRowCard
                row={row}
                canonical={canonical}
                kindLabel={kindLabel}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function SuggestionRowCard({
  row,
  canonical,
  kindLabel,
}: {
  row: SuggestionRow;
  canonical: CanonicalOption[];
  kindLabel: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<
    "idle" | "promote" | "merge" | "reject" | "split"
  >("idle");
  // Phase 9.22  org rows store the canonical name on the pending org
  // row (not on suggestion row), so seed correctedLabel from there
  // when available.
  const initialLabel = row.pendingOrganisationName ?? row.customText;
  const [correctedLabel, setCorrectedLabel] = useState(initialLabel);
  const [correctedCity, setCorrectedCity] = useState(
    row.pendingOrganisationCity ?? "",
  );
  const [mergeTarget, setMergeTarget] = useState("");
  const [reason, setReason] = useState("");
  const isOrgKind = row.kind === "organisation";
  // 2026-10-20  "A | B" is two professions. Preview the parts with the
  // same splitter the action uses; canonical parts show as such.
  // 2026-12: any profession row can be split, and the admin edits the
  // parts. "Cashier and petrol attendant" has no "|" but is two roles;
  // "Health and Safety Officer" has an "and" but is one. Only a person
  // can tell, so the editor opens with a guess and the admin corrects it.
  const splittable = row.kind === "profession";
  const hasAliasField = row.kind === "profession" || row.kind === "skill";
  const [parts, setParts] = useState<string[]>(() => {
    if (row.kind !== "profession") return [];
    const canonicalLabels = canonical.map((c) => c.label);
    const typed = hasProfessionSeparator(row.customText)
      ? splitProfessionText(row.customText, canonicalLabels)
      : null;
    const guess = typed
      ? [typed.primary, ...typed.secondaries]
      : guessProfessionParts(row.customText);
    const padded = guess.slice(0, SPLIT_PARTS_MAX);
    while (padded.length < 2) padded.push("");
    return padded;
  });
  const filledParts = parts.map((x) => x.trim()).filter((x) => x.length >= 2);
  const [aliases, setAliases] = useState("");
  const [rememberAlias, setRememberAlias] = useState(true);
  const canonicalKeys = new Set(canonical.map((c) => c.label.toLowerCase()));

  function onSplit() {
    setError(null);
    if (filledParts.length < 2) {
      setError("A split needs at least two professions.");
      return;
    }
    startTransition(async () => {
      const res = await splitTaxonomySuggestion({
        suggestionId: row.id,
        parts: filledParts,
      });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      router.refresh();
    });
  }

  function onPromote() {
    setError(null);
    startTransition(async () => {
      const res = await promoteTaxonomySuggestion({
        suggestionId: row.id,
        correctedLabel:
          correctedLabel.trim() !== initialLabel.trim()
            ? correctedLabel
            : undefined,
        // Phase 9.22  city field only meaningful for org-kind; the
        // action ignores it for other kinds.
        ...(isOrgKind ? { correctedCity } : {}),
        ...(hasAliasField && aliases.trim() ? { aliases } : {}),
      });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      router.refresh();
    });
  }

  function onMerge() {
    setError(null);
    if (!mergeTarget) {
      setError("Pick an existing entry to merge into.");
      return;
    }
    startTransition(async () => {
      const res = await mergeTaxonomySuggestion({
        suggestionId: row.id,
        targetSlug: mergeTarget,
        ...(hasAliasField ? { rememberAlias } : {}),
      });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      router.refresh();
    });
  }

  function onReject() {
    setError(null);
    if (reason.trim().length < 2) {
      setError("Add a short rejection reason (>= 2 chars).");
      return;
    }
    startTransition(async () => {
      const res = await rejectTaxonomySuggestion({
        suggestionId: row.id,
        reason: reason.trim(),
      });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="rounded-[var(--radius-md)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] p-4">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <p className="font-display text-lg text-[color:var(--color-ink)]">
            {row.customText}
          </p>
          <p className="mt-0.5 text-xs text-[color:var(--color-ink-soft)]">
            <Users className="mr-1 inline size-3" aria-hidden="true" />
            {row.submitterCount} submitter{row.submitterCount === 1 ? "" : "s"}
            {" · first "}
            {formatDateZA(row.submittedAt)}
            {isOrgKind && row.pendingOrganisationCity && (
              <> · seeker said city: <strong>{row.pendingOrganisationCity}</strong></>
            )}
          </p>
          {row.staleNote && (
            <p className="mt-1.5 inline-block rounded-[var(--radius-sm)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface-sunk)] px-2 py-1 text-xs text-[color:var(--color-ink-soft)]">
              No longer on their profile. They now have{" "}
              <strong className="text-[color:var(--color-ink)]">{row.staleNote}</strong>
              , so this is safe to reject.
            </p>
          )}
        </div>
        {mode === "idle" && (
          <div className="flex flex-wrap gap-2">
            {splittable && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setMode("split")}
              >
                <Scissors className="mr-1 size-3.5" aria-hidden="true" />
                Split
              </Button>
            )}
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => setMode("promote")}
            >
              <CheckCircle2 className="mr-1 size-3.5" aria-hidden="true" />
              Promote
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setMode("merge")}
            >
              <GitMerge className="mr-1 size-3.5" aria-hidden="true" />
              Merge
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setMode("reject")}
            >
              <ShieldOff className="mr-1 size-3.5" aria-hidden="true" />
              Reject
            </Button>
          </div>
        )}
      </header>

      {mode === "split" && (
        <div className="mt-4 rounded-[var(--radius-sm)] border border-[color:var(--color-accent)] bg-[color:var(--color-accent-tint)] p-3">
          <p className="text-[0.7rem] uppercase tracking-[0.22em] text-[color:var(--color-accent)]">
            <Scissors className="mr-1 inline size-3" aria-hidden="true" />
            Split into separate professions
          </p>
          <ol className="mt-2 space-y-2">
            {parts.map((part, i) => {
              const known = canonicalKeys.has(part.trim().toLowerCase());
              return (
                <li key={i} className="grid gap-1 sm:flex sm:items-center sm:gap-2">
                  <label
                    htmlFor={`split-${row.id}-${i}`}
                    className="text-xs text-[color:var(--color-ink-soft)] sm:w-24 sm:shrink-0"
                  >
                    {i === 0 ? "Main" : "Also does"}
                  </label>
                  <input
                    id={`split-${row.id}-${i}`}
                    type="text"
                    value={part}
                    onChange={(e) =>
                      setParts((prev) =>
                        prev.map((x, j) => (j === i ? e.target.value : x)),
                      )
                    }
                    maxLength={80}
                    disabled={pending}
                    placeholder={i === 0 ? "e.g. Cashier" : "e.g. Petrol Attendant"}
                    className="w-full min-w-0 rounded-[var(--radius-sm)] border border-[color:var(--color-hairline)] bg-[color:var(--color-paper)] px-3 py-2 text-sm sm:flex-1"
                  />
                  <span className="text-xs text-[color:var(--color-ink-soft)] sm:w-28 sm:shrink-0">
                    {part.trim().length < 2
                      ? ""
                      : known
                        ? "In the list"
                        : "New, needs review"}
                  </span>
                  {parts.length > 2 && (
                    <button
                      type="button"
                      onClick={() =>
                        setParts((prev) => prev.filter((_, j) => j !== i))
                      }
                      disabled={pending}
                      className="text-xs text-[color:var(--color-ink-soft)] underline underline-offset-2 hover:text-[color:var(--color-ink)]"
                    >
                      Remove
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
          {parts.length < SPLIT_PARTS_MAX && (
            <button
              type="button"
              onClick={() => setParts((prev) => [...prev, ""])}
              disabled={pending}
              className="mt-2 text-xs text-[color:var(--color-ink)] underline underline-offset-2"
            >
              Add another
            </button>
          )}
          <p className="mt-2 text-xs text-[color:var(--color-ink-soft)]">
            Edit the wording so each line is one profession. Every submitter
            still carrying the original text gets the main one as their
            headline and the rest as extra professions on the same profile. A
            line that is not in the list yet becomes its own row here for you
            to promote or merge.
          </p>
          <div className="mt-3 flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setMode("idle")}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={onSplit}
              disabled={pending || filledParts.length < 2}
            >
              {pending ? "Splitting" : "Confirm split"}
            </Button>
          </div>
        </div>
      )}

      {mode === "promote" && (
        <div className="mt-4 rounded-[var(--radius-sm)] border border-[color:var(--color-brand)] bg-[color:var(--color-brand-tint)] p-3">
          <label className="block text-[0.7rem] uppercase tracking-[0.22em] text-[color:var(--color-brand-strong)]">
            <PencilLine className="mr-1 inline size-3" aria-hidden="true" />
            {isOrgKind
              ? "Verified employer name (edit casing / spelling / abbreviations before promoting)"
              : "Promote with corrected label (leave as-is to keep original)"}
          </label>
          <input
            type="text"
            value={correctedLabel}
            onChange={(e) => setCorrectedLabel(e.target.value)}
            maxLength={80}
            disabled={pending}
            className="mt-1 w-full rounded-[var(--radius-sm)] border border-[color:var(--color-hairline)] bg-[color:var(--color-paper)] px-3 py-2 text-sm"
          />
          {hasAliasField && (
            <>
              <label
                htmlFor={`aliases-${row.id}`}
                className="mt-3 block text-[0.7rem] uppercase tracking-[0.22em] text-[color:var(--color-brand-strong)]"
              >
                Also known as (optional, comma separated)
              </label>
              <input
                id={`aliases-${row.id}`}
                type="text"
                value={aliases}
                onChange={(e) => setAliases(e.target.value)}
                maxLength={400}
                disabled={pending}
                placeholder={
                  row.kind === "skill"
                    ? "e.g. Fast-moving consumer goods"
                    : "e.g. HR Officer, Human Resources"
                }
                className="mt-1 w-full rounded-[var(--radius-sm)] border border-[color:var(--color-hairline)] bg-[color:var(--color-paper)] px-3 py-2 text-sm"
              />
              <p className="mt-1 text-xs text-[color:var(--color-ink-soft)]">
                The full name if this is an abbreviation, or the abbreviation
                if this is the full name. Anyone who types either lands on this
                entry. Capitals, spaces and symbols are already ignored.
              </p>
            </>
          )}
          {isOrgKind && (
            <>
              <label className="mt-3 block text-[0.7rem] uppercase tracking-[0.22em] text-[color:var(--color-brand-strong)]">
                Verified city (empty = no city on file)
              </label>
              <input
                type="text"
                value={correctedCity}
                onChange={(e) => setCorrectedCity(e.target.value)}
                maxLength={80}
                disabled={pending}
                placeholder="e.g. Sandton"
                className="mt-1 w-full rounded-[var(--radius-sm)] border border-[color:var(--color-hairline)] bg-[color:var(--color-paper)] px-3 py-2 text-sm"
              />
              <p className="mt-2 text-xs italic text-[color:var(--color-ink-soft)]">
                Promoting marks this org as verified seeker-named. It
                does NOT grant vacancy-posting rights, the employer
                still needs to sign up + complete KYC for that.
              </p>
            </>
          )}
          <div className="mt-3 flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setMode("idle");
                setCorrectedLabel(initialLabel);
                setCorrectedCity(row.pendingOrganisationCity ?? "");
              }}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={onPromote}
              disabled={pending || correctedLabel.trim().length < 2}
            >
              {pending ? "Promoting" : "Confirm promote"}
            </Button>
          </div>
        </div>
      )}

      {mode === "merge" && (
        <div className="mt-4 rounded-[var(--radius-sm)] border border-[color:var(--color-accent)] bg-[color:var(--color-accent-tint)] p-3">
          <ComboboxField
            label={`Merge into existing ${kindLabel}`}
            value={mergeTarget}
            onChange={setMergeTarget}
            options={canonical}
            placeholder={`Search existing ${kindLabel}s…`}
            helpText="All profiles carrying this exact custom text will be re-pointed at the target."
          />
          {hasAliasField && (
            <label className="mt-3 flex items-start gap-2 text-xs text-[color:var(--color-ink)]">
              <input
                type="checkbox"
                checked={rememberAlias}
                onChange={(e) => setRememberAlias(e.target.checked)}
                disabled={pending}
                className="mt-0.5"
              />
              <span>
                Remember &ldquo;{row.customText}&rdquo; as another name for the
                target, so the next person who types it lands there
                automatically. Untick if this wording is a mistake, not a
                real synonym.
              </span>
            </label>
          )}
          <div className="mt-3 flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setMode("idle");
                setMergeTarget("");
              }}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={onMerge}
              disabled={pending || !mergeTarget}
            >
              {pending ? "Merging" : "Confirm merge"}
            </Button>
          </div>
        </div>
      )}

      {mode === "reject" && (
        <div className="mt-4 rounded-[var(--radius-sm)] border border-[color:var(--color-danger)] bg-[color:var(--color-danger)]/5 p-3">
          <label className="block text-[0.7rem] uppercase tracking-[0.22em] text-[color:var(--color-danger)]">
            Rejection reason (audit log; user not notified)
          </label>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            disabled={pending}
            maxLength={280}
            rows={2}
            placeholder="Why reject? (spam, joke, abusive, etc.)"
            className="mt-1 w-full rounded-[var(--radius-sm)] border border-[color:var(--color-hairline)] bg-[color:var(--color-paper)] px-3 py-2 text-sm"
          />
          <p className="mt-1 text-[0.65rem] italic text-[color:var(--color-ink-soft)]">
            The submitter&rsquo;s profile data is preserved. This just removes
            the suggestion from the queue.
          </p>
          <div className="mt-3 flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setMode("idle");
                setReason("");
              }}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={onReject}
              disabled={pending || reason.trim().length < 2}
            >
              {pending ? "Rejecting" : "Confirm reject"}
            </Button>
          </div>
        </div>
      )}

      {error && (
        <p
          role="alert"
          className="mt-3 flex items-start gap-2 text-xs text-[color:var(--color-danger)]"
        >
          <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}
    </div>
  );
}

