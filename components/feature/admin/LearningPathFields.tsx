"use client";

/**
 * The one labelled form for a learning path. Used by the review dialog
 * for a live path and by the review dialog for an AI draft, so both read
 * the same way: every field named, skills picked from the taxonomy (a
 * course is only shown to seekers who need a skill it names), and any
 * name that is not a skill called out where the admin can fix it.
 */

import { X } from "lucide-react";

import { CustomSelect } from "@/components/ui/CustomSelect";
import { MultiSelectComboboxField } from "@/components/ui/MultiSelectComboboxField";

export interface PathFormState {
  title: string;
  provider: string;
  providerKind: string;
  cost: "free" | "subsidised" | "paid";
  costNote: string;
  outcome: string;
  durationWeeks: string;
  /** Skill names exactly as stored: taxonomy labels plus any strays. */
  skills: string[];
  national: boolean;
  url: string;
  sebenzaReviewed: boolean;
}

export interface SkillOption {
  slug: string;
  label: string;
}

const KINDS = [
  { value: "seta", label: "SETA" },
  { value: "tvet", label: "TVET college" },
  { value: "university", label: "University" },
  { value: "open", label: "Open / online" },
];

const COSTS = [
  { value: "free", label: "Free" },
  { value: "subsidised", label: "Subsidised" },
  { value: "paid", label: "Paid" },
];

/** Split typed skill names into taxonomy labels and names that are not skills. */
export function splitSkillNames(
  names: string[],
  skills: SkillOption[],
): { linked: string[]; unlinked: string[] } {
  const byLower = new Map(skills.map((s) => [s.label.toLowerCase(), s.label]));
  const linked: string[] = [];
  const unlinked: string[] = [];
  for (const raw of names) {
    const name = raw.trim();
    if (!name) continue;
    const hit = byLower.get(name.toLowerCase());
    if (hit) {
      if (!linked.includes(hit)) linked.push(hit);
    } else if (!unlinked.includes(name)) unlinked.push(name);
  }
  return { linked, unlinked };
}

const INPUT =
  "min-h-11 w-full rounded-[var(--radius-sm)] border border-[color:var(--color-hairline)] bg-[color:var(--color-paper)] px-3 text-sm outline-none focus:border-[color:var(--color-brand)]";

function Label({
  htmlFor,
  children,
  hint,
}: {
  htmlFor?: string;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <label
      htmlFor={htmlFor}
      className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3 text-[0.7rem] uppercase tracking-[0.2em] text-[color:var(--color-ink)]"
    >
      <span>{children}</span>
      {hint && (
        <span className="normal-case tracking-normal text-[color:var(--color-ink-soft)]">
          {hint}
        </span>
      )}
    </label>
  );
}

export function LearningPathFields({
  idPrefix,
  form,
  onChange,
  skills,
  urlLabel = "Course link",
  urlHint,
  showReviewed = false,
}: {
  idPrefix: string;
  form: PathFormState;
  onChange: (next: PathFormState) => void;
  skills: SkillOption[];
  urlLabel?: string;
  urlHint?: string;
  showReviewed?: boolean;
}) {
  const set = <K extends keyof PathFormState>(k: K, v: PathFormState[K]) =>
    onChange({ ...form, [k]: v });
  const { linked, unlinked } = splitSkillNames(form.skills, skills);
  const kinds = KINDS.some((k) => k.value === form.providerKind)
    ? KINDS
    : [...KINDS, { value: form.providerKind, label: form.providerKind }];

  return (
    <div className="grid gap-4">
      <div>
        <Label htmlFor={`${idPrefix}-title`}>Course title</Label>
        <input
          id={`${idPrefix}-title`}
          className={INPUT}
          value={form.title}
          onChange={(e) => set("title", e.target.value)}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor={`${idPrefix}-provider`}>Provider</Label>
          <input
            id={`${idPrefix}-provider`}
            className={INPUT}
            value={form.provider}
            onChange={(e) => set("provider", e.target.value)}
          />
        </div>
        <div>
          <Label>Provider type</Label>
          <CustomSelect
            ariaLabel="Provider type"
            value={form.providerKind}
            onChange={(v) => set("providerKind", v)}
            options={kinds}
          />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <Label>Cost</Label>
          <CustomSelect
            ariaLabel="Cost"
            value={form.cost}
            onChange={(v) => set("cost", v as PathFormState["cost"])}
            options={COSTS}
          />
        </div>
        <div>
          <Label htmlFor={`${idPrefix}-weeks`}>Duration (weeks)</Label>
          <input
            id={`${idPrefix}-weeks`}
            className={INPUT}
            inputMode="numeric"
            value={form.durationWeeks}
            onChange={(e) =>
              set("durationWeeks", e.target.value.replace(/[^0-9]/g, ""))
            }
          />
        </div>
        <div>
          <Label htmlFor={`${idPrefix}-costnote`} hint="optional">
            Cost note
          </Label>
          <input
            id={`${idPrefix}-costnote`}
            className={INPUT}
            value={form.costNote}
            placeholder="e.g. Stipend paid during training"
            onChange={(e) => set("costNote", e.target.value)}
          />
        </div>
      </div>
      <div>
        <Label htmlFor={`${idPrefix}-outcome`}>
          What the seeker walks away with
        </Label>
        <textarea
          id={`${idPrefix}-outcome`}
          rows={3}
          className={`${INPUT} py-2.5 leading-relaxed`}
          value={form.outcome}
          onChange={(e) => set("outcome", e.target.value)}
        />
      </div>
      <div>
        <MultiSelectComboboxField
          id={`${idPrefix}-skills`}
          label="Skills this course builds"
          helpText="Seekers see this course only when they need one of these skills."
          values={linked}
          onChange={(next) => set("skills", [...next, ...unlinked])}
          options={skills.map((s) => ({ value: s.label, label: s.label }))}
          placeholder="Search the skills list…"
        />
        {unlinked.length > 0 && (
          <div
            role="status"
            className="mt-2 rounded-[var(--radius-sm)] border border-[color:var(--color-accent)] bg-[color:var(--color-accent-tint)] px-3 py-2 text-xs text-[color:var(--color-ink)]"
          >
            <p>
              Not in the skills list, so no seeker is matched on{" "}
              {unlinked.length === 1 ? "it" : "them"}. Remove{" "}
              {unlinked.length === 1 ? "it" : "them"} and pick the right skill
              above.
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {unlinked.map((name) => (
                <button
                  key={name}
                  type="button"
                  aria-label={`Remove ${name}`}
                  onClick={() =>
                    set(
                      "skills",
                      form.skills.filter((s) => s.trim() !== name),
                    )
                  }
                  className="inline-flex min-h-8 items-center gap-1 rounded-[var(--radius-pill)] border border-[color:var(--color-ink)] bg-[color:var(--color-paper)] px-2.5 text-xs"
                >
                  {name}
                  <X className="size-3" aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      <div>
        <Label htmlFor={`${idPrefix}-url`} hint={urlHint}>
          {urlLabel}
        </Label>
        <input
          id={`${idPrefix}-url`}
          className={INPUT}
          inputMode="url"
          placeholder="https://"
          value={form.url}
          onChange={(e) => set("url", e.target.value)}
        />
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
        <label className="flex min-h-9 items-center gap-2">
          <input
            type="checkbox"
            checked={form.national}
            onChange={(e) => set("national", e.target.checked)}
            className="size-4 accent-[color:var(--color-brand)]"
          />
          Available nationally
        </label>
        {showReviewed && (
          <label className="flex min-h-9 items-center gap-2">
            <input
              type="checkbox"
              checked={form.sebenzaReviewed}
              onChange={(e) => set("sebenzaReviewed", e.target.checked)}
              className="size-4 accent-[color:var(--color-brand)]"
            />
            Reviewed by Sebenza
          </label>
        )}
      </div>
    </div>
  );
}

/** A plain, safe "open this link" check: only http(s) links are offered. */
export function safeHttpUrl(raw: string): string | null {
  const v = raw.trim();
  if (!/^https?:\/\//i.test(v)) return null;
  try {
    return new URL(v).toString();
  } catch {
    return null;
  }
}
