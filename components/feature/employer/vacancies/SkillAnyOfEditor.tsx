"use client";

/**
 * "Any one of" groups for a vacancy's skills (2026-12-13).
 *
 * The employer has already picked the skills above. Here they say which
 * of them are alternatives: "React, Angular or Vue" becomes one
 * requirement that any of the three meets. Each group is a row of the
 * picked skills as toggle chips, so nothing is typed twice and a skill
 * can only sit in one group.
 *
 * The same thing can be typed in the skills box: "React or Angular or
 * Vue" followed by a comma. The form turns that into a group and it
 * appears here, ready to adjust.
 */

import { useTranslations } from "next-intl";
import { Plus, X } from "lucide-react";
import {
  MAX_ANY_OF_GROUPS,
  MAX_ANY_OF_SIZE,
} from "@/lib/vacancy/skill-requirements";

interface Props {
  /** The vacancy's picked skills, in order (slugs). */
  skills: string[];
  /** Label for a slug; pending free-text entries return themselves. */
  labelFor: (slug: string) => string;
  /** Groups being edited. A group may hold fewer than two skills while
   *  the employer is still building it; the form cleans on save. */
  groups: string[][];
  onChange: (next: string[][]) => void;
  disabled?: boolean;
}

export function SkillAnyOfEditor({
  skills,
  labelFor,
  groups,
  onChange,
  disabled,
}: Props) {
  const t = useTranslations("employerVacancies.form.anyOf");

  // Nothing to group until two skills are picked.
  if (skills.length < 2 && groups.length === 0) return null;

  const picked = new Set(skills);
  const visible = groups.map((group) => group.filter((s) => picked.has(s)));
  const ownerOf = new Map<string, number>();
  visible.forEach((group, index) => {
    for (const slug of group) ownerOf.set(slug, index);
  });
  const ungrouped = skills.filter((slug) => !ownerOf.has(slug));
  const canAdd =
    !disabled && groups.length < MAX_ANY_OF_GROUPS && ungrouped.length >= 2;

  function toggle(groupIndex: number, slug: string) {
    onChange(
      visible.map((group, index) => {
        if (index !== groupIndex) return group;
        if (group.includes(slug)) return group.filter((s) => s !== slug);
        if (group.length >= MAX_ANY_OF_SIZE) return group;
        return [...group, slug];
      }),
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-[var(--radius-sm)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] p-4">
      <div>
        <p className="text-[0.7rem] uppercase tracking-[0.22em] text-[color:var(--color-ink)]">
          {t("heading")}
        </p>
        <p className="mt-1 text-xs text-[color:var(--color-ink-soft)]">
          {t("sub")}
        </p>
      </div>

      {visible.map((group, groupIndex) => {
        const choices = skills.filter(
          (slug) => ownerOf.get(slug) === groupIndex || !ownerOf.has(slug),
        );
        return (
          <fieldset
            // Groups have no identity of their own; position is stable
            // for the life of this render and nothing inside holds state.
            key={groupIndex}
            className="rounded-[var(--radius-sm)] border border-[color:var(--color-brand)] bg-[color:var(--color-brand-tint)] p-3"
          >
            <legend className="px-1 text-[0.65rem] uppercase tracking-[0.2em] text-[color:var(--color-brand-strong)]">
              {t("groupLegend", { number: groupIndex + 1 })}
            </legend>
            <ul className="flex flex-wrap gap-2">
              {choices.map((slug) => {
                const on = group.includes(slug);
                return (
                  <li key={slug}>
                    <button
                      type="button"
                      aria-pressed={on}
                      disabled={disabled}
                      onClick={() => toggle(groupIndex, slug)}
                      className={
                        "min-h-9 rounded-[var(--radius-pill)] border px-3 py-1.5 text-xs transition-colors " +
                        (on
                          ? "border-[color:var(--color-ink)] bg-[color:var(--color-ink)] text-[color:var(--color-paper)]"
                          : "border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] text-[color:var(--color-ink)] hover:border-[color:var(--color-ink)]")
                      }
                    >
                      {labelFor(slug)}
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <p
                className={
                  "text-xs " +
                  (group.length >= 2
                    ? "text-[color:var(--color-ink)]"
                    : "italic text-[color:var(--color-ink-soft)]")
                }
              >
                {group.length >= 2
                  ? t("reads", {
                      list: group.map(labelFor).join(` ${t("or")} `),
                    })
                  : t("needTwo")}
              </p>
              <button
                type="button"
                disabled={disabled}
                onClick={() =>
                  onChange(visible.filter((_, index) => index !== groupIndex))
                }
                className="inline-flex items-center gap-1 text-[0.7rem] uppercase tracking-[0.18em] text-[color:var(--color-ink-soft)] underline hover:text-[color:var(--color-ink)]"
              >
                <X className="size-3" aria-hidden="true" />
                {t("remove")}
              </button>
            </div>
          </fieldset>
        );
      })}

      <button
        type="button"
        disabled={!canAdd}
        onClick={() => onChange([...visible, []])}
        className="inline-flex h-9 items-center gap-1.5 self-start rounded-[var(--radius-pill)] border border-[color:var(--color-ink)] px-3 text-xs font-medium text-[color:var(--color-ink)] hover:bg-[color:var(--color-ink)] hover:text-[color:var(--color-paper)] disabled:cursor-not-allowed disabled:border-[color:var(--color-hairline)] disabled:text-[color:var(--color-ink-soft)] disabled:hover:bg-transparent disabled:hover:text-[color:var(--color-ink-soft)]"
      >
        <Plus className="size-3.5" aria-hidden="true" />
        {t("add")}
      </button>
    </div>
  );
}
