import { cn } from "@/lib/utils";

interface Props {
  /** One entry per requirement, as display labels. An entry with more
   *  than one label is an "any one of" group. */
  requirements: string[][];
  /** The lead-in for a group, already translated ("Any one of"). */
  anyOneLabel: string;
  className?: string;
}

/**
 * A vacancy's skills as the requirements they are (2026-12-13). A
 * single skill is a chip; an "any one of" group is ONE outlined chip
 * holding its alternatives, so nobody reads "React, Angular, Vue" as
 * three separate asks. Presentation only; no hooks, server-safe.
 */
export function SkillRequirementChips({
  requirements,
  anyOneLabel,
  className,
}: Props) {
  if (requirements.length === 0) return null;
  return (
    <ul className={cn("flex flex-wrap gap-2", className)}>
      {requirements.map((requirement) =>
        requirement.length > 1 ? (
          <li
            key={requirement.join("|")}
            className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1 rounded-[var(--radius-pill)] border border-[color:var(--color-brand)] bg-[color:var(--color-brand-tint)] px-2.5 py-0.5 text-xs text-[color:var(--color-ink)]"
          >
            <span className="text-[0.62rem] uppercase tracking-[0.16em] text-[color:var(--color-brand-strong)]">
              {anyOneLabel}
            </span>
            {requirement.map((label, index) => (
              <span key={label} className="inline-flex items-center gap-1.5">
                {index > 0 && (
                  <span
                    aria-hidden="true"
                    className="text-[color:var(--color-ink-soft)]"
                  >
                    /
                  </span>
                )}
                {label}
              </span>
            ))}
          </li>
        ) : (
          <li
            key={requirement[0]}
            className="rounded-[var(--radius-pill)] border border-[color:var(--color-hairline)] bg-[color:var(--color-paper)] px-2.5 py-0.5 text-xs text-[color:var(--color-ink)]"
          >
            {requirement[0]}
          </li>
        ),
      )}
    </ul>
  );
}
