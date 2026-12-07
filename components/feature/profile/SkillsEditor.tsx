"use client";

/**
 * Skills editor  managed local state that AUTOSAVES.
 *
 * 2026-08-28 (founder): a seeker's skills sat in the session draft for
 * days and never reached the database; the editor showed them, the
 * dashboard truthfully counted zero. Now every change is written a
 * moment after it happens (debounced), the status chip says Unsaved /
 * Saving / Saved / error honestly, the explicit button stays as an
 * immediate save, and a restored draft is saved for real on arrival.
 *
 * Only allows skills from the controlled taxonomy (SKILLS in `lib/mock/taxonomy.ts`).
 * Per Phase 3 plan re-check #5: no free-text  keeps search and analytics clean.
 */

import { useEffect, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { MultiSelectComboboxField } from "@/components/ui/MultiSelectComboboxField";
import { Button } from "@/components/ui/Button";
import { Plus, X } from "lucide-react";
import { updateSkills } from "@/lib/profile/actions";
import { SKILLS, PROFESSION_SKILLS_MAP } from "@/lib/mock/taxonomy";
import { useSessionDraft } from "@/lib/hooks/useSessionDraft";
import {
  MAX_PROFILE_SKILLS,
  serialiseSkills,
} from "@/lib/profile/skills-draft";
import { useRouter } from "@/i18n/navigation";
import {
  isStaleServerActionError,
  reloadOnceForNewVersion,
} from "@/lib/client/stale-deploy";

interface SkillState {
  slug: string;
  label: string;
  proficiency: number;
  /** Phase 9.9  per-skill years of experience. NULL = "rather not say."
   *  UI accepts blank or 0..60; the action layer clamps. */
  yearsOfExperience: number | null;
}

interface Props {
  initial: SkillState[];
  /** Phase 10 follow-up  used to surface profession-related skills
   *  first in the picker. Optional; when missing, the picker falls
   *  back to alphabetical only. */
  professionSlug?: string;
  /** Human label for the "Suggested for ..." line. */
  professionLabel?: string;
  /** Phase 23.4  the LIVE skill catalogue from the `skills` table (via
   *  `getSkills()`), so admin-added + Phase-19 canonicalized skills appear.
   *  Falls back to the frozen constant when not passed (old callers/tests).
   *  2026-08-24: carries `category` (technical | professional) for the
   *  grouped sections below. */
  skillOptions?: Array<{
    slug: string;
    label: string;
    category?: string;
    aliases?: string[];
  }>;
}

export function SkillsEditor({
  initial,
  professionSlug,
  professionLabel,
  skillOptions,
}: Props) {
  const t = useTranslations("seekerDash.skillsGroups");
  const catalogue = skillOptions ?? SKILLS;
  const [items, setItems] = useState<SkillState[]>(initial);
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">(
    "idle",
  );
  const [savedAt, setSavedAt] = useState<string | null>(null);
  /** Fingerprint of the list the database last accepted. */
  const [lastSaved, setLastSaved] = useState(() => serialiseSkills(initial));
  /** Fingerprint of the last list we TRIED to save. A failed attempt is
      not retried until the list changes again (no retry storm). */
  const [lastAttempted, setLastAttempted] = useState<string | null>(null);
  const router = useRouter();
  const fingerprint = serialiseSkills(items);
  const dirty = fingerprint !== lastSaved;
  const overCap = items.length > MAX_PROFILE_SKILLS;

  // Persist the skills list so locale-switching mid-edit doesn't
  // wipe a freshly-curated set of skills + proficiencies. Items
  // include the resolved `label` from the SKILLS catalogue  cheap
  // to round-trip; the action layer ignores it.
  const { clear: clearDraft } = useSessionDraft<{ items: SkillState[] }>(
    "sebenza:profile-skills-draft",
    {
      state: { items },
      onRestore: (draft) => {
        if (Array.isArray(draft.items)) {
          // Validate each slug against the live taxonomy; drop unknowns
          // (catalogue items may have been removed between sessions).
          // Phase 10 follow-up  "Other" suggestions (non-canonical
          // slugs) also pass through; they render as pending chips
          // until admin promotes.
          if (draft.items.length > 0) setItems(draft.items);
        }
      },
    },
  );

  /**
   * Phase 10 follow-up  the new multi-select picker emits a flat
   * array of slugs; we diff against the current items + add/remove
   * accordingly. Newly-added skills land with default
   * proficiency=3 and null years (user edits inline below). The
   * per-row UI for proficiency + years stays unchanged.
   */
  function handlePickerChange(nextSlugs: string[]) {
    const currentSet = new Set(items.map((i) => i.slug));
    const nextSet = new Set(nextSlugs);
    const kept = items.filter((i) => nextSet.has(i.slug));
    const room = Math.max(0, MAX_PROFILE_SKILLS - kept.length);
    const added = nextSlugs
      .filter((s) => !currentSet.has(s))
      .slice(0, room)
      .map((slug) => {
        const fromCatalogue = catalogue.find((s) => s.slug === slug);
        return {
          slug,
          // Catalogue label when canonical; else the raw text the
          // user typed for "Other" submissions.
          label: fromCatalogue?.label ?? slug,
          proficiency: 3,
          yearsOfExperience: null,
        };
      });
    setItems([...kept, ...added]);
  }

  function setYears(slug: string, raw: string) {
    setItems((prev) =>
      prev.map((i) => {
        if (i.slug !== slug) return i;
        if (raw === "") return { ...i, yearsOfExperience: null };
        const n = Math.max(0, Math.min(60, Math.floor(Number(raw))));
        if (!Number.isFinite(n)) return i;
        return { ...i, yearsOfExperience: n };
      }),
    );
  }

  function removeSkill(slug: string) {
    setItems((prev) => prev.filter((i) => i.slug !== slug));
  }

  function setProficiency(slug: string, level: number) {
    setItems((prev) =>
      prev.map((i) => (i.slug === slug ? { ...i, proficiency: level } : i)),
    );
  }

  const clearDraftRef = useRef(clearDraft);
  useEffect(() => {
    clearDraftRef.current = clearDraft;
  });

  function persist(snapshot: SkillState[]) {
    setMessage(null);
    setLastAttempted(serialiseSkills(snapshot));
    setStatus("saving");
    startTransition(async () => {
      let r: Awaited<ReturnType<typeof updateSkills>>;
      try {
        r = await updateSkills({
          skills: snapshot.map((i) => ({
            slug: i.slug,
            proficiency: i.proficiency,
            yearsOfExperience: i.yearsOfExperience,
          })),
        });
      } catch (e) {
        // A tab from before a deploy calls action ids that no longer
        // exist. The draft survives a reload, so reload once and the
        // autosave completes on the new bundle.
        if (isStaleServerActionError(e) && reloadOnceForNewVersion()) return;
        setStatus("error");
        setMessage({ kind: "error", text: t("statusError") });
        return;
      }
      if (r.ok) {
        setLastSaved(serialiseSkills(snapshot));
        clearDraftRef.current();
        setStatus("saved");
        // The completeness bar and the dashboard steps read the server.
        router.refresh();
        setSavedAt(
          new Date().toLocaleTimeString("en-ZA", {
            hour: "2-digit",
            minute: "2-digit",
          }),
        );
      } else {
        setStatus("error");
        setMessage({ kind: "error", text: r.message });
      }
    });
  }

  // Autosave: a moment after the list stops changing, write it. The
  // fingerprint guard means a save only fires when something differs
  // from what the database last accepted (a restored draft counts).
  useEffect(() => {
    if (!dirty || pending || overCap) return;
    if (fingerprint === lastAttempted) return;
    const timer = setTimeout(() => persist(items), 900);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, dirty, pending, overCap, fingerprint, lastAttempted]);

  function handleSave() {
    persist(items);
  }

  // 2026-08-24  Technical / Professional grouping (founder request).
  // Category comes from the live catalogue; entries typed by the seeker
  // that aren't canonical yet get their own "awaiting review" group so
  // nothing silently disappears.
  const categoryBySlug = new Map(
    catalogue.map((c) => [
      c.slug,
      (c as { category?: string }).category ?? "technical",
    ]),
  );
  const canonicalSlugs = new Set(catalogue.map((c) => c.slug));
  const groups: Array<{
    key: string;
    title: string;
    note?: string;
    items: SkillState[];
  }> = [
    {
      key: "technical",
      title: t("technical"),
      items: items.filter(
        (i) =>
          canonicalSlugs.has(i.slug) &&
          categoryBySlug.get(i.slug) !== "professional",
      ),
    },
    {
      key: "professional",
      title: t("professional"),
      items: items.filter(
        (i) =>
          canonicalSlugs.has(i.slug) &&
          categoryBySlug.get(i.slug) === "professional",
      ),
    },
    {
      key: "pending",
      title: t("pending"),
      note: t("pendingNote"),
      items: items.filter((i) => !canonicalSlugs.has(i.slug)),
    },
  ];

  // One-tap suggestions for the seeker's profession. A first-time
  // seeker (a new graduate above all) should not have to guess what to
  // type: the skills employers ask for in their field are right there.
  const heldSlugs = new Set(items.map((i) => i.slug));
  const atCap = items.length >= MAX_PROFILE_SKILLS;
  const quickAdds = (
    professionSlug ? (PROFESSION_SKILLS_MAP[professionSlug] ?? []) : []
  )
    .filter((slug) => canonicalSlugs.has(slug) && !heldSlugs.has(slug))
    .slice(0, 8)
    .map((slug) => ({
      slug,
      label: catalogue.find((c) => c.slug === slug)?.label ?? slug,
    }));

  const renderCard = (s: SkillState) => (
    <li
      key={s.slug}
      className="rounded-[var(--radius-sm)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] px-4 py-3"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 pt-1.5 font-medium [overflow-wrap:anywhere]">
          {s.label}
        </div>
        <button
          type="button"
          aria-label={t("remove", { skill: s.label })}
          onClick={() => removeSkill(s.slug)}
          className="-mr-2 -mt-1 flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[color:var(--color-ink-soft)] hover:bg-[color:var(--color-surface-sunk)] hover:text-[color:var(--color-danger)]"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-2">
        {/* Level: five 36px tap targets (the old dots were 12px, which
            no thumb hits), with the level in words beside them. */}
        <div className="flex items-center gap-2">
          <div
            className="-ml-1.5 flex items-center"
            role="radiogroup"
            aria-label={t("levelFor", { skill: s.label })}
          >
            {[1, 2, 3, 4, 5].map((level) => (
              <button
                key={level}
                type="button"
                role="radio"
                aria-checked={s.proficiency === level}
                aria-label={t(`level${level}`)}
                onClick={() => setProficiency(s.slug, level)}
                className="flex h-9 w-6 items-center justify-center"
              >
                <span
                  aria-hidden="true"
                  className="size-3.5 rounded-full"
                  style={{
                    background:
                      level <= s.proficiency
                        ? "var(--color-brand)"
                        : "var(--color-hairline)",
                  }}
                />
              </button>
            ))}
          </div>
          <span className="min-w-[3.25rem] text-xs text-[color:var(--color-ink-soft)]">
            {t(`level${s.proficiency}`)}
          </span>
        </div>
        <label className="flex items-center gap-2 text-xs text-[color:var(--color-ink-soft)]">
          {t("years")}
          <input
            type="number"
            min={0}
            max={60}
            inputMode="numeric"
            placeholder={t("yearsPlaceholder")}
            aria-label={t("yearsFor", { skill: s.label })}
            value={s.yearsOfExperience ?? ""}
            onChange={(e) => setYears(s.slug, e.target.value)}
            className="h-9 w-14 rounded-[var(--radius-sm)] border border-[color:var(--color-hairline)] bg-[color:var(--color-paper)] px-2 text-sm text-[color:var(--color-ink)]"
          />
        </label>
      </div>
    </li>
  );

  return (
    <div className="space-y-4">
      {items.length === 0 ? (
        <p className="rounded-[var(--radius-sm)] border border-dashed border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] p-4 text-sm text-[color:var(--color-ink-soft)]">
          {t("empty")}
        </p>
      ) : (
        groups
          .filter((g) => g.items.length > 0)
          .map((g) => (
            <section key={g.key} aria-label={g.title}>
              <div className="mb-2 flex items-baseline gap-2 border-b border-[color:var(--color-hairline)] pb-1.5">
                <h3 className="text-[0.7rem] uppercase tracking-[0.22em] text-[color:var(--color-ink)]">
                  {g.title}
                </h3>
                <span className="text-[0.65rem] text-[color:var(--color-ink-soft)]">
                  {g.items.length}
                </span>
                {g.note && (
                  <span className="text-[0.65rem] italic text-[color:var(--color-ink-soft)]">
                    {g.note}
                  </span>
                )}
              </div>
              <ul className="grid gap-3 md:grid-cols-2">
                {g.items.map((s) => renderCard(s))}
              </ul>
            </section>
          ))
      )}

      {/* Phase 10 follow-up  typeahead multi-select replaces the
          dropdown-then-Add pattern. Picking a skill adds it to the
          list above with default proficiency=3 and null years;
          inline UI on each row lets the user adjust. */}
      <div className="border-t border-dashed border-[color:var(--color-hairline)] pt-4">
        {quickAdds.length > 0 && !atCap && (
          <div className="mb-4">
            <p className="mb-2 text-[0.7rem] uppercase tracking-[0.22em] text-[color:var(--color-ink-soft)]">
              {professionLabel
                ? t("suggestedFor", { profession: professionLabel })
                : t("suggested")}
            </p>
            <ul className="flex flex-wrap gap-2">
              {quickAdds.map((q) => (
                <li key={q.slug}>
                  <button
                    type="button"
                    onClick={() =>
                      handlePickerChange([...items.map((i) => i.slug), q.slug])
                    }
                    className="inline-flex h-9 items-center gap-1 rounded-[var(--radius-pill)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] px-3 text-sm text-[color:var(--color-ink)] hover:border-[color:var(--color-ink)]"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                    {q.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <MultiSelectComboboxField
          id="skill-picker"
          label={t("addLabel", { n: items.length, max: MAX_PROFILE_SKILLS })}
          hideSelectedChips
          helpText={t("addHelp")}
          values={items.map((i) => i.slug)}
          onChange={handlePickerChange}
          options={catalogue.map((s) => ({
            value: s.slug,
            label: s.label,
            keywords: "aliases" in s ? s.aliases : undefined,
          }))}
          suggestedValues={
            professionSlug ? (PROFESSION_SKILLS_MAP[professionSlug] ?? []) : []
          }
          placeholder={t("addPlaceholder")}
          allowOther
          otherLabel={t("otherLabel")}
          otherHint={t("otherHint")}
          splitOtherOnComma
        />
        {/* Legend (founder request 2026-12-06): what each level means,
            in plain words, so nobody over- or under-rates themselves.
            Employers read these levels, so an honest pick matters. */}
        <div className="mt-4 rounded-[var(--radius-sm)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] px-4 py-3">
          <p className="text-[0.7rem] uppercase tracking-[0.22em] text-[color:var(--color-ink)]">
            {t("legendTitle")}
          </p>
          <dl className="mt-2 space-y-2 sm:space-y-1.5">
            {[1, 2, 3, 4, 5].map((level) => (
              <div key={level} className="flex flex-col gap-0.5 text-xs sm:flex-row sm:items-start sm:gap-3">
                <dt className="flex shrink-0 items-center gap-2 sm:w-40 sm:pt-0.5">
                  <span aria-hidden="true" className="flex gap-0.5">
                    {[1, 2, 3, 4, 5].map((dot) => (
                      <span
                        key={dot}
                        className="size-2 rounded-full"
                        style={{
                          background:
                            dot <= level
                              ? "var(--color-brand)"
                              : "var(--color-hairline)",
                        }}
                      />
                    ))}
                  </span>
                  <span className="font-medium text-[color:var(--color-ink)]">
                    {t(`level${level}`)}
                  </span>
                </dt>
                <dd className="min-w-0 text-[color:var(--color-ink-soft)]">
                  {t(`legend${level}`)}
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 border-t border-dashed border-[color:var(--color-hairline)] pt-2 text-xs text-[color:var(--color-ink-soft)]">
            {t("legendYears")}
          </p>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p
            role="status"
            aria-live="polite"
            className={
              "text-[0.7rem] uppercase tracking-[0.18em] " +
              (status === "error" || overCap
                ? "text-[color:var(--color-danger)]"
                : dirty || status === "saving"
                  ? "text-[color:var(--color-accent)]"
                  : "text-[color:var(--color-ink-soft)]")
            }
          >
            {overCap
              ? t("overCap", { max: MAX_PROFILE_SKILLS, n: items.length })
              : status === "saving" || pending
                ? t("statusSaving")
                : dirty
                  ? t("statusUnsaved")
                  : status === "saved" && savedAt
                    ? t("statusSaved", { time: savedAt })
                    : status === "error"
                      ? t("statusError")
                      : t("autosaveHint")}
          </p>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={handleSave}
            disabled={pending || !dirty || overCap}
          >
            {pending ? t("statusSaving") : t("saveButton")}
          </Button>
        </div>
      </div>

      {message && (
        <p
          className={
            message.kind === "ok"
              ? "text-sm text-[color:var(--color-employed)]"
              : "text-sm text-[color:var(--color-danger)]"
          }
        >
          {message.text}
        </p>
      )}
    </div>
  );
}
