/**
 * "Your route": the role blueprint drawn as three stations (core, expected,
 * next-level tracks) in Civic Editorial. Server component.
 *
 * 2026-12-06 rebuild: each level carries a readiness ring, every skill
 * the seeker does not hold opens to show how to prove it plus "I already
 * have this" and "add to my list", and next-level routes fold away so a
 * phone shows three short levels instead of one long scroll. Folding is
 * native <details>: it works before any script loads.
 */

import { getTranslations } from "next-intl/server";
import { Check, ChevronDown, Circle } from "lucide-react";

import type {
  RouteMap as RouteMapData,
  RouteSkill,
} from "@/lib/blueprints/engine";
import { StartTrackButton } from "@/components/feature/seeker/learning/StartTrackButton";
import { AcceptRecommendationButton } from "@/components/feature/seeker/learning/AcceptRecommendationButton";
import {
  HaveSkillButton,
  type HaveSkillLabels,
} from "@/components/feature/seeker/compass/HaveSkillButton";
import { ReadinessRing } from "@/components/feature/seeker/compass/ReadinessRing";

function SkillLine({
  skill,
  onList,
  haveLabels,
  proveLabel,
}: {
  skill: RouteSkill;
  onList: boolean;
  haveLabels: HaveSkillLabels;
  proveLabel: string;
}) {
  if (skill.owned) {
    return (
      <li className="flex items-start gap-2.5 py-1.5">
        <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-[color:var(--color-brand)] text-[color:var(--color-paper)]">
          <Check className="size-3" aria-hidden="true" />
        </span>
        <span className="text-sm text-[color:var(--color-ink)]">
          {skill.label}
        </span>
      </li>
    );
  }
  return (
    <li>
      <details className="group/skill">
        <summary className="flex min-h-9 cursor-pointer list-none items-start gap-2.5 py-1.5 [&::-webkit-details-marker]:hidden">
          <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full border border-dashed border-[color:var(--color-ink-soft)] text-[color:var(--color-ink-soft)]">
            <Circle className="size-2" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1 text-sm text-[color:var(--color-ink)]">
            {skill.label}
            {skill.demand && skill.demand.searches > 0 && (
              <span className="ml-2 rounded-[var(--radius-pill)] border border-[color:var(--color-accent)] bg-[color:var(--color-accent-tint)] px-1.5 py-0.5 text-[0.58rem] uppercase tracking-[0.16em] text-[color:var(--color-accent)]">
                {skill.demand.searches}
              </span>
            )}
          </span>
          <ChevronDown
            className="mt-0.5 size-4 shrink-0 text-[color:var(--color-ink-soft)] transition-transform duration-200 group-open/skill:rotate-180"
            aria-hidden="true"
          />
        </summary>
        <div className="compass-reveal mb-2 ml-7 border-l-2 border-[color:var(--color-accent)] pl-3">
          {skill.proveIt && (
            <p className="text-sm text-[color:var(--color-ink-soft)]">
              <span className="text-[0.62rem] uppercase tracking-[0.18em]">
                {proveLabel}{" "}
              </span>
              <span className="text-[color:var(--color-ink)]">
                {skill.proveIt}
              </span>
            </p>
          )}
          <div className="mt-2 flex flex-wrap items-start gap-2">
            <HaveSkillButton
              key={skill.slug}
              skillSlug={skill.slug}
              labels={haveLabels}
              compact
            />
            <AcceptRecommendationButton
              skillSlug={skill.slug}
              skillLabel={skill.label}
              alreadyOnList={onList}
            />
          </div>
        </div>
      </details>
    </li>
  );
}

export async function RouteMap({
  data,
  professionLabel,
  activeLearningSlugs,
}: {
  data: RouteMapData;
  professionLabel: string;
  /** Skills already on the seeker's learning list. */
  activeLearningSlugs?: ReadonlySet<string>;
}) {
  const t = await getTranslations("seekerDash.grow.route");
  const tStep = await getTranslations("seekerDash.grow.step");
  const tGrow = await getTranslations("seekerDash.grow");
  const active = activeLearningSlugs ?? new Set<string>();
  const haveLabels: HaveSkillLabels = {
    have: tStep("have"),
    having: tStep("having"),
    had: tStep("had"),
    hadHint: tStep("hadHint"),
  };
  const proveLabel = tGrow("proveIt");
  const startLabels = {
    start: t("start"),
    starting: t("starting"),
    started: t("started"),
  };
  const stations: Array<{
    n: string;
    title: string;
    covered: number;
    total: number;
    skills: RouteSkill[];
  }> = [
    {
      n: "01",
      title: t("core"),
      covered: data.coreCovered,
      total: data.core.length,
      skills: data.core,
    },
    {
      n: "02",
      title: t("expected"),
      covered: data.expectedCovered,
      total: data.expected.length,
      skills: data.expected,
    },
  ];
  // The first route the seeker has not finished starts open.
  const openTrack = data.tracks.find(
    (tr) => tr.ownedCount < tr.skills.length,
  )?.name;

  return (
    <section aria-labelledby="route-h">
      <header className="mb-5">
        <h2 id="route-h" className="font-display text-2xl md:text-3xl">
          {t("title", { profession: professionLabel })}
        </h2>
        <p className="mt-1.5 max-w-2xl text-sm text-[color:var(--color-ink-soft)]">
          {t("sub")}
        </p>
      </header>

      <ol className="grid gap-6 md:grid-cols-[1fr_1fr_1.4fr]">
        {stations.map((s) => {
          const done = s.total > 0 && s.covered >= s.total;
          return (
            <li
              key={s.n}
              className="rounded-[var(--radius-md)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] p-4"
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="flex items-baseline gap-2">
                    <span className="font-display text-xl italic text-[color:var(--color-accent)]">
                      {s.n}
                    </span>
                    <h3 className="text-[0.72rem] uppercase tracking-[0.22em] text-[color:var(--color-ink)]">
                      {s.title}
                    </h3>
                  </div>
                  {done && (
                    <span className="compass-pop mt-1 inline-flex rounded-[var(--radius-pill)] bg-[color:var(--color-brand-tint)] px-2 py-0.5 text-[0.62rem] uppercase tracking-[0.18em] text-[color:var(--color-brand-strong)]">
                      {t("levelDone")}
                    </span>
                  )}
                </div>
                <ReadinessRing
                  covered={s.covered}
                  total={s.total}
                  size={48}
                  label={t("ringLabel", {
                    covered: s.covered,
                    total: s.total,
                    level: s.title,
                  })}
                />
              </div>
              <ul className="mt-2">
                {s.skills.map((sk) => (
                  <SkillLine
                    key={sk.slug}
                    skill={sk}
                    onList={active.has(sk.slug)}
                    haveLabels={haveLabels}
                    proveLabel={proveLabel}
                  />
                ))}
              </ul>
            </li>
          );
        })}

        <li className="rounded-[var(--radius-md)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] p-4">
          <div className="flex items-baseline gap-2">
            <span className="font-display text-xl italic text-[color:var(--color-accent)]">
              03
            </span>
            <h3 className="text-[0.72rem] uppercase tracking-[0.22em] text-[color:var(--color-ink)]">
              {t("next")}
            </h3>
          </div>
          <div className="mt-3 grid gap-2">
            {data.tracks.map((track) => {
              const missing = track.skills
                .filter((sk) => !sk.owned)
                .map((sk) => sk.slug);
              const pct =
                track.skills.length > 0
                  ? Math.round((track.ownedCount / track.skills.length) * 100)
                  : 0;
              return (
                <details
                  key={track.name}
                  open={track.name === openTrack}
                  className="group/track rounded-[var(--radius-sm)] border border-[color:var(--color-hairline)] bg-[color:var(--color-paper)]"
                >
                  <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0 flex-1">
                      <span className="block font-display text-lg leading-tight">
                        {track.name}
                      </span>
                      <span
                        aria-hidden="true"
                        className="mt-1.5 block h-1 overflow-hidden rounded-full bg-[color:var(--color-surface-sunk)]"
                      >
                        <span
                          className="block h-full rounded-full bg-[color:var(--color-brand)] transition-[width] duration-500"
                          style={{ width: `${pct}%` }}
                        />
                      </span>
                    </span>
                    <span className="font-display tabular text-sm text-[color:var(--color-ink)]">
                      {track.ownedCount}
                      <span className="text-[color:var(--color-ink-soft)]">
                        /{track.skills.length}
                      </span>
                    </span>
                    <ChevronDown
                      className="size-4 shrink-0 text-[color:var(--color-ink-soft)] transition-transform duration-200 group-open/track:rotate-180"
                      aria-hidden="true"
                    />
                  </summary>
                  <div className="compass-reveal px-4 pb-4">
                    <ul>
                      {track.skills.map((sk) => (
                        <SkillLine
                          key={sk.slug}
                          skill={sk}
                          onList={active.has(sk.slug)}
                          haveLabels={haveLabels}
                          proveLabel={proveLabel}
                        />
                      ))}
                    </ul>
                    {missing.length > 0 && (
                      <div className="mt-3">
                        <StartTrackButton
                          trackName={track.name}
                          missingSlugs={missing}
                          labels={startLabels}
                        />
                      </div>
                    )}
                  </div>
                </details>
              );
            })}
          </div>
        </li>
      </ol>

      <p className="mt-5 text-xs text-[color:var(--color-ink-soft)]">
        {t("honest")}
      </p>
    </section>
  );
}
