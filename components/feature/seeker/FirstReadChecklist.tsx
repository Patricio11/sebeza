import { getTranslations } from "next-intl/server";
import { Check, ArrowRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { MIN_SKILLS } from "@/lib/seeker/profile-gaps";

/**
 * 2026-12-09: the top of the seeker dashboard, until it is done.
 *
 * The longer "next steps" list further down treats every field alike.
 * This names the three an employer actually reads first (photo, short
 * summary, three skills) and puts one tap between the person and each.
 * Renders nothing once all three are in place.
 *
 * Server component: no client JavaScript (No-Flash).
 */
export async function FirstReadChecklist({
  hasPhoto,
  hasSummary,
  skillCount,
}: {
  hasPhoto: boolean;
  hasSummary: boolean;
  skillCount: number;
}) {
  const hasSkills = skillCount >= MIN_SKILLS;
  const doneCount = [hasPhoto, hasSummary, hasSkills].filter(Boolean).length;
  if (doneCount === 3) return null;

  const t = await getTranslations("seekerDash.overview.firstRead");
  const items = [
    { key: "photo", done: hasPhoto, label: t("photo"), why: t("photoWhy"), href: "/dashboard/profile#avatar" },
    { key: "summary", done: hasSummary, label: t("summary"), why: t("summaryWhy"), href: "/dashboard/profile#bio" },
    {
      key: "skills",
      done: hasSkills,
      label: t("skills"),
      why: t("skillsWhy", { count: skillCount }),
      href: "/dashboard/profile#skills",
    },
  ];

  return (
    <section
      aria-labelledby="first-read-h"
      className="mb-6 rounded-[var(--radius-md)] border-2 border-[color:var(--color-ink)] bg-[color:var(--color-surface)] p-5 md:p-6"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="first-read-h" className="font-display text-xl leading-tight">
          {t("title")}
        </h2>
        <span className="text-[0.7rem] uppercase tracking-[0.2em] tabular text-[color:var(--color-brand-strong)]">
          {t("progress", { done: doneCount })}
        </span>
      </div>
      <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[color:var(--color-ink-soft)]">
        {t("lead")}
      </p>

      <ul className="mt-4 divide-y divide-[color:var(--color-hairline)] border-y border-[color:var(--color-hairline)]">
        {items.map((item) => (
          <li key={item.key} className="flex items-center gap-3 py-3">
            <span
              aria-hidden="true"
              className={
                "inline-flex size-6 shrink-0 items-center justify-center rounded-full " +
                (item.done
                  ? "bg-[color:var(--color-brand)] text-white"
                  : "border-2 border-[color:var(--color-ink)]")
              }
            >
              {item.done && <Check className="size-4" />}
            </span>
            <div className="min-w-0 flex-1">
              <div
                className={
                  "text-sm font-medium " +
                  (item.done
                    ? "text-[color:var(--color-ink-soft)] line-through"
                    : "text-[color:var(--color-ink)]")
                }
              >
                {item.label}
              </div>
              {!item.done && (
                <div className="text-xs leading-snug text-[color:var(--color-ink-soft)]">
                  {item.why}
                </div>
              )}
            </div>
            {item.done ? (
              <span className="shrink-0 text-xs text-[color:var(--color-employed)]">{t("done")}</span>
            ) : (
              <Link
                href={item.href as never}
                className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-[var(--radius-pill)] bg-[color:var(--color-ink)] px-4 text-sm font-medium text-[color:var(--color-paper)]"
              >
                {t("add")}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
