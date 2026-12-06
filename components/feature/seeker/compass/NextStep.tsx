/**
 * The compass's first screen (2026-12-06): ONE next step with its why,
 * its proof and its how, then a short "after that" list. Server
 * components; the only client parts are the two action buttons.
 */

import { getTranslations } from "next-intl/server";
import {
  ArrowRight,
  BadgeCheck,
  BookOpen,
  ChevronDown,
  Flame,
  Lightbulb,
  Target,
} from "lucide-react";

import { Link } from "@/i18n/navigation";
import type { LearningPath, SkillRecommendation } from "@/lib/mock/growth";
import type { WeeklyProgress } from "@/lib/seeker/weekly-progress";
import { AcceptRecommendationButton } from "@/components/feature/seeker/learning/AcceptRecommendationButton";
import { OpenLearningPathButton } from "@/components/feature/seeker/learning/OpenLearningPathButton";
import { HelpLink } from "@/components/feature/help/HelpLink";
import { HaveSkillButton, type HaveSkillLabels } from "./HaveSkillButton";
import { ReasonChip } from "./ReasonChip";
import { PracticeCheck } from "./PracticeCheck";
import { practiceFor } from "@/lib/blueprints/practice";

/** The "why" sentence in the seeker's language, English as the fallback. */
export function recDetailText(
  t: (key: string, values?: Record<string, string | number>) => string,
  rec: SkillRecommendation,
): string {
  if (!rec.detailParts || rec.detailParts.length === 0) return rec.detail;
  return rec.detailParts.map((p) => t(`detail.${p.key}`, p.values)).join(" ");
}

export async function haveSkillLabels(): Promise<HaveSkillLabels> {
  const t = await getTranslations("seekerDash.grow.step");
  return {
    have: t("have"),
    having: t("having"),
    had: t("had"),
    hadHint: t("hadHint"),
  };
}

/** Quick check: two practice questions, folded until the seeker opens it. */
export async function PracticeFold({
  skillSlug,
  skillLabel,
}: {
  skillSlug: string;
  skillLabel: string;
}) {
  const t = await getTranslations("seekerDash.grow.practice");
  const questions = practiceFor(skillSlug, skillLabel);
  return (
    <details className="group/practice rounded-[var(--radius-sm)] border border-dashed border-[color:var(--color-accent)] bg-[color:var(--color-paper)]">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 py-2 [&::-webkit-details-marker]:hidden">
        <Lightbulb
          className="size-4 shrink-0 text-[color:var(--color-accent)]"
          aria-hidden="true"
        />
        <span className="min-w-0 flex-1 text-sm font-medium text-[color:var(--color-ink)]">
          {t("title", { count: questions.length })}
        </span>
        <ChevronDown
          className="size-4 shrink-0 text-[color:var(--color-ink-soft)] transition-transform duration-200 group-open/practice:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <div className="compass-reveal px-3 pb-3">
        <PracticeCheck
          key={skillSlug}
          questions={questions}
          labels={{
            counter: questions.map((_, i) =>
              t("counter", { n: i + 1, total: questions.length }),
            ),
            think: t("think"),
            reveal: t("reveal"),
            covers: t("covers"),
            yes: t("yes"),
            notYet: t("notYet"),
            resultAll: t("resultAll"),
            resultSome: t("resultSome"),
            resultNone: t("resultNone"),
            again: t("again"),
            honest: t("honest"),
          }}
        />
      </div>
    </details>
  );
}

export async function NextStepCard({
  rec,
  onList,
  path,
  coachOn,
  highlight,
}: {
  rec: SkillRecommendation;
  onList: boolean;
  /** A reviewed learning path that teaches this skill, when one exists. */
  path: LearningPath | null;
  coachOn: boolean;
  highlight: boolean;
}) {
  const t = await getTranslations("seekerDash.grow");
  const labels = await haveSkillLabels();

  return (
    <section
      aria-labelledby="next-step-h"
      className="rounded-[var(--radius-md)] border-2 border-[color:var(--color-ink)] bg-[color:var(--color-surface)] p-5 md:p-7"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[0.7rem] uppercase tracking-[0.24em] text-[color:var(--color-accent)]">
          {t("step.eyebrow")}
        </span>
        <ReasonChip reason={rec.reason} label={t(`reason.${rec.reason}`)} />
        {rec.track && (
          <span className="rounded-[var(--radius-pill)] border border-[color:var(--color-hairline)] bg-[color:var(--color-paper)] px-2.5 py-0.5 text-[0.62rem] uppercase tracking-[0.18em] text-[color:var(--color-ink-soft)]">
            {rec.track}
          </span>
        )}
        {highlight && (
          <span className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-[color:var(--color-accent)] bg-[color:var(--color-accent-tint)] px-2 py-0.5 text-[0.62rem] uppercase tracking-[0.18em] text-[color:var(--color-accent)]">
            <Target className="size-3" aria-hidden="true" />
            {t("step.vacancyGap")}
          </span>
        )}
      </div>

      <h2
        id="next-step-h"
        className="mt-2 font-display text-3xl leading-tight md:text-4xl"
      >
        {rec.skill.label}
      </h2>
      <p className="mt-2 max-w-2xl text-sm text-[color:var(--color-ink-soft)] md:text-base">
        {recDetailText(t, rec)}
      </p>

      {rec.unmetPrereqs && rec.unmetPrereqs.length > 0 && (
        <p className="mt-2">
          <span className="rounded-[var(--radius-pill)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface-sunk)] px-2.5 py-1 text-xs text-[color:var(--color-ink-soft)]">
            {t("step.requires", { skills: rec.unmetPrereqs.join(", ") })}
          </span>
        </p>
      )}

      <dl className="mt-5 grid gap-4 border-t border-dashed border-[color:var(--color-hairline)] pt-4 md:grid-cols-2">
        <div>
          <dt className="flex items-center gap-1.5 text-[0.66rem] uppercase tracking-[0.2em] text-[color:var(--color-ink-soft)]">
            <BookOpen className="size-3.5" aria-hidden="true" />
            {t("step.how")}
          </dt>
          <dd className="mt-1.5 text-sm text-[color:var(--color-ink)]">
            {path ? (
              <div className="flex flex-col items-start gap-2">
                <span>
                  <span className="font-medium">{path.title}</span>
                  <span className="text-[color:var(--color-ink-soft)]">
                    {" · "}
                    {path.provider}
                    {" · "}
                    {t("duration", { weeks: path.durationWeeks })}
                  </span>
                </span>
                {path.url && (
                  <OpenLearningPathButton
                    url={path.url}
                    title={path.title}
                    provider={path.provider}
                    providerKind={path.providerKind}
                  />
                )}
              </div>
            ) : (
              <div className="flex flex-col items-start gap-2">
                <span>{t("step.howNone")}</span>
                <HelpLink
                  role="seeker"
                  slug="finding-the-right-course"
                  label={t("step.howHelp")}
                />
              </div>
            )}
          </dd>
        </div>
        {rec.proveIt && (
          <div>
            <dt className="flex items-center gap-1.5 text-[0.66rem] uppercase tracking-[0.2em] text-[color:var(--color-ink-soft)]">
              <BadgeCheck className="size-3.5" aria-hidden="true" />
              {t("step.prove")}
            </dt>
            <dd className="mt-1.5 text-sm text-[color:var(--color-ink)]">
              {rec.proveIt}
            </dd>
          </div>
        )}
      </dl>

      <div className="mt-4">
        <PracticeFold skillSlug={rec.skill.slug} skillLabel={rec.skill.label} />
      </div>

      <div className="mt-5 flex flex-wrap items-start gap-x-3 gap-y-2">
        <HaveSkillButton
          key={rec.skill.slug}
          skillSlug={rec.skill.slug}
          labels={labels}
        />
        <AcceptRecommendationButton
          skillSlug={rec.skill.slug}
          skillLabel={rec.skill.label}
          alreadyOnList={onList}
        />
        {coachOn && (
          <Link
            href="/dashboard/coach"
            className="inline-flex min-h-9 items-center gap-1.5 px-1 text-sm text-[color:var(--color-ink)] underline decoration-[color:var(--color-accent)] decoration-2 underline-offset-4"
          >
            {t("step.practice")}
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        )}
      </div>
    </section>
  );
}

/** One compact line per further recommendation. */
export async function StepRow({
  rec,
  onList,
  highlight,
}: {
  rec: SkillRecommendation;
  onList: boolean;
  highlight: boolean;
}) {
  const t = await getTranslations("seekerDash.grow");
  const labels = await haveSkillLabels();
  return (
    <li
      className={
        "rounded-[var(--radius-sm)] border bg-[color:var(--color-surface)] " +
        (highlight
          ? "border-2 border-[color:var(--color-accent)]"
          : "border-[color:var(--color-hairline)]")
      }
    >
      <details className="group">
        <summary className="flex min-h-12 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 [&::-webkit-details-marker]:hidden">
          <span className="font-display text-lg text-[color:var(--color-ink)]">
            {rec.skill.label}
          </span>
          <ReasonChip reason={rec.reason} label={t(`reason.${rec.reason}`)} />
          {rec.unmetPrereqs && rec.unmetPrereqs.length > 0 && (
            <span className="rounded-[var(--radius-pill)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface-sunk)] px-2 py-0.5 text-[0.68rem] text-[color:var(--color-ink-soft)]">
              {t("step.requires", { skills: rec.unmetPrereqs.join(", ") })}
            </span>
          )}
          <span
            aria-hidden="true"
            className="ml-auto text-lg leading-none text-[color:var(--color-ink-soft)] transition-transform duration-200 group-open:rotate-45"
          >
            +
          </span>
        </summary>
        <div className="compass-reveal border-t border-dashed border-[color:var(--color-hairline)] px-4 py-3">
          <p className="max-w-2xl text-sm text-[color:var(--color-ink-soft)]">
            {recDetailText(t, rec)}
          </p>
          {rec.proveIt && (
            <p className="mt-2 max-w-2xl text-sm text-[color:var(--color-ink)]">
              <span className="text-[0.62rem] uppercase tracking-[0.18em] text-[color:var(--color-ink-soft)]">
                {t("proveIt")}{" "}
              </span>
              {rec.proveIt}
            </p>
          )}
          <div className="mt-3">
            <PracticeFold
              skillSlug={rec.skill.slug}
              skillLabel={rec.skill.label}
            />
          </div>
          <div className="mt-3 flex flex-wrap items-start gap-x-3 gap-y-2">
            <HaveSkillButton
              key={rec.skill.slug}
              skillSlug={rec.skill.slug}
              labels={labels}
              compact
            />
            <AcceptRecommendationButton
              skillSlug={rec.skill.slug}
              skillLabel={rec.skill.label}
              alreadyOnList={onList}
            />
          </div>
        </div>
      </details>
    </li>
  );
}

/** Weekly goal pips + streak. */
export async function WeekGoal({ week }: { week: WeeklyProgress }) {
  const t = await getTranslations("seekerDash.grow.week");
  const pips = Array.from({ length: week.goal }, (_, i) => i < week.thisWeek);
  return (
    <div
      className="flex flex-wrap items-center gap-x-4 gap-y-1.5"
      title={t("hint")}
    >
      <div className="flex items-center gap-2">
        <span className="text-[0.66rem] uppercase tracking-[0.2em] text-[color:var(--color-ink-soft)]">
          {t("title")}
        </span>
        <span aria-hidden="true" className="flex items-center gap-1">
          {pips.map((on, i) => (
            <span
              key={i}
              className={
                "size-3 rounded-full border transition-colors duration-300 " +
                (on
                  ? "border-[color:var(--color-brand)] bg-[color:var(--color-brand)]"
                  : "border-[color:var(--color-ink-soft)] bg-transparent")
              }
            />
          ))}
        </span>
        <span className="text-sm text-[color:var(--color-ink)]">
          {week.goalReached
            ? t("done")
            : t("progress", { done: week.thisWeek, goal: week.goal })}
        </span>
      </div>
      {week.streakWeeks >= 2 && (
        <span className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] bg-[color:var(--color-accent-tint)] px-2.5 py-0.5 text-xs font-medium text-[color:var(--color-ink)]">
          <Flame
            className="size-3.5 text-[color:var(--color-accent)]"
            aria-hidden="true"
          />
          {t("streak", { weeks: week.streakWeeks })}
        </span>
      )}
    </div>
  );
}
