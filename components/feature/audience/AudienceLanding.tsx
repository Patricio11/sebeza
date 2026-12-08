import { getTranslations } from "next-intl/server";
import { ArrowRight, ArrowUpRight, BadgeCheck, Clock, Lock, MapPin } from "lucide-react";

import { SiteHeader } from "@/components/layout/SiteHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { SAChevron } from "@/components/ui/SAChevron";
import { FaqJsonLd } from "@/components/seo/StructuredData";
import { Link } from "@/i18n/navigation";
import { getTalentDirectory, type TalentDirectory } from "@/db/queries/talent-directory";

/**
 * The public front door for the people who hire (2026-12-07): one page
 * for employers (`/employers`) and one for recruitment agencies
 * (`/recruiters`). Before this, the only employer-facing URL was the
 * sign-up form, which robots.txt blocks, so nobody searching "hire
 * staff in <town>" could ever land on Sebenza.
 *
 * Same honesty rules as /marketing:
 *   - the town and profession counts are read from the register on
 *     render, never typed in; when the register cannot be read the
 *     section says so instead of inventing numbers
 *   - every step describes something that is switched on today
 *   - no pricing beyond what /marketing already states
 *
 * Both calls to action lead into the existing sign-up flow
 * (`/sign-up/employer`, where the form asks employer or recruiter).
 * Server-rendered, no client JS of its own.
 */
export async function AudienceLanding({
  kind,
  locale,
}: {
  kind: "employers" | "recruiters";
  locale: string;
}) {
  const t = await getTranslations("audience");
  const tk = (key: string) => t(`${kind}.${key}` as never);

  let directory: TalentDirectory = { total: 0, towns: [], professions: [] };
  try {
    directory = await getTalentDirectory();
  } catch {
    // Register unreachable: the section falls back to its honest
    // "search to see who is near you" line.
  }
  const nfmt = new Intl.NumberFormat(locale);
  const towns = directory.towns.slice(0, 8);
  const professions = directory.professions.slice(0, 8);
  const hasDirectory = towns.length > 0 || professions.length > 0;

  const steps = [1, 2, 3, 4].map((n) => ({
    title: tk(`s${n}t`),
    body: tk(`s${n}b`),
  }));
  const reasons = [
    { icon: <Clock className="size-5" aria-hidden="true" />, n: 1 },
    { icon: <BadgeCheck className="size-5" aria-hidden="true" />, n: 2 },
    { icon: <Lock className="size-5" aria-hidden="true" />, n: 3 },
    { icon: <MapPin className="size-5" aria-hidden="true" />, n: 4 },
  ].map((r) => ({
    icon: r.icon,
    title: t(`shared.w${r.n}t` as never),
    body: t(`shared.w${r.n}b` as never),
  }));
  const faq = [1, 2, 3, 4, 5].map((n) => ({
    question: t(`shared.q${n}` as never),
    answer: t(`shared.a${n}` as never),
  }));

  return (
    <>
      <FaqJsonLd items={faq} />
      <SiteHeader />
      <main id="main" className="bg-[color:var(--color-paper)]">
        {/* Hero */}
        <section className="border-b-2 border-[color:var(--color-ink)] bg-[color:var(--color-surface)]">
          <div className="mx-auto grid max-w-[1320px] grid-cols-[minmax(0,880px)] px-5 py-14 md:px-10 md:py-20">
            <Eyebrow>{tk("eyebrow")}</Eyebrow>
            <h1 className="mt-4 font-display text-4xl leading-[1.02] tracking-[-0.02em] md:text-6xl">
              {tk("h1a")}
              <br />
              <span className="italic text-[color:var(--color-brand-strong)]">
                {tk("h1bItalic")}
              </span>
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-relaxed text-[color:var(--color-ink-soft)]">
              {tk("lead")}
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <PillLink href="/sign-up/employer" primary>
                {t("shared.ctaRegister")}
              </PillLink>
              <PillLink href="/search">{t("shared.ctaSearch")}</PillLink>
            </div>
            <p className="mt-4 text-xs text-[color:var(--color-ink-soft)]">
              {t("shared.microcopy")}
            </p>
          </div>
        </section>

        {/* Live counts */}
        <section className="mx-auto max-w-[1320px] px-5 py-14 md:px-10 md:py-20">
          <Eyebrow>{t("shared.whereEyebrow")}</Eyebrow>
          <SectionHeading>{t("shared.whereHeading")}</SectionHeading>
          {hasDirectory ? (
            <>
              <p className="mt-4 max-w-2xl leading-relaxed text-[color:var(--color-ink-soft)]">
                {t("shared.whereLead", { count: directory.total })}
              </p>
              <div className="mt-8 grid gap-10 md:grid-cols-2">
                {towns.length > 0 && (
                  <CountList
                    label={t("shared.townsLabel")}
                    rows={towns.map((town) => ({
                      key: town.citySlug,
                      href: `/talent/in/${town.citySlug}`,
                      name: town.cityLabel,
                      note: town.provinceLabel,
                      count: nfmt.format(town.count),
                    }))}
                  />
                )}
                {professions.length > 0 && (
                  <CountList
                    label={t("shared.professionsLabel")}
                    rows={professions.map((p) => ({
                      key: p.slug,
                      href: `/talent/${p.slug}`,
                      name: p.label,
                      note: null,
                      count: nfmt.format(p.count),
                    }))}
                  />
                )}
              </div>
              <Link
                href={"/talent" as never}
                className="mt-8 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-[color:var(--color-brand-strong)] hover:underline"
              >
                {t("shared.browseAll")}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </>
          ) : (
            <p className="mt-4 max-w-2xl leading-relaxed text-[color:var(--color-ink-soft)]">
              {t("shared.whereEmpty")}
            </p>
          )}
        </section>

        {/* How it works */}
        <section className="border-y border-[color:var(--color-hairline)] bg-[color:var(--color-surface)]">
          <div className="mx-auto max-w-[1320px] px-5 py-14 md:px-10 md:py-20">
            <Eyebrow>{t("shared.howEyebrow")}</Eyebrow>
            <SectionHeading>{t("shared.howHeading")}</SectionHeading>
            <ol className="mt-8 grid gap-px overflow-hidden rounded-[var(--radius-lg)] bg-[color:var(--color-hairline)] md:grid-cols-2">
              {steps.map((s, i) => (
                <li key={s.title} className="bg-[color:var(--color-surface)] p-7 md:p-8">
                  <div className="font-display text-3xl tabular text-[color:var(--color-brand-strong)]">
                    {String(i + 1).padStart(2, "0")}
                  </div>
                  <h3 className="mt-3 font-display text-xl leading-tight text-[color:var(--color-ink)]">
                    {s.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[color:var(--color-ink-soft)]">
                    {s.body}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Why different */}
        <section className="mx-auto max-w-[1320px] px-5 py-14 md:px-10 md:py-20">
          <Eyebrow>{t("shared.whyEyebrow")}</Eyebrow>
          <SectionHeading>{t("shared.whyHeading")}</SectionHeading>
          <div className="mt-8 grid gap-x-10 gap-y-8 sm:grid-cols-2">
            {reasons.map((r) => (
              <div key={r.title} className="border-l-2 border-[color:var(--color-brand)] pl-5">
                <div className="text-[color:var(--color-brand-strong)]">{r.icon}</div>
                <h3 className="mt-2 font-display text-xl leading-tight">{r.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[color:var(--color-ink-soft)]">
                  {r.body}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* FAQ */}
        <section className="border-t border-[color:var(--color-hairline)] bg-[color:var(--color-surface)]">
          <div className="mx-auto grid max-w-[1320px] grid-cols-[minmax(0,880px)] px-5 py-14 md:px-10 md:py-20">
            <Eyebrow>{t("shared.faqEyebrow")}</Eyebrow>
            <SectionHeading>{t("shared.faqHeading")}</SectionHeading>
            <dl className="mt-8 divide-y divide-[color:var(--color-hairline)] border-y border-[color:var(--color-hairline)]">
              {faq.map((f) => (
                <div key={f.question} className="py-6">
                  <dt className="font-display text-xl leading-snug text-[color:var(--color-ink)]">
                    {f.question}
                  </dt>
                  <dd className="mt-2 max-w-2xl leading-relaxed text-[color:var(--color-ink-soft)]">
                    {f.answer}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* Final CTA */}
        <section className="bg-[color:var(--color-ink)] text-[color:var(--color-paper)]">
          <div className="mx-auto grid max-w-[1320px] grid-cols-[minmax(0,880px)] px-5 py-14 md:px-10 md:py-20">
            <h2 className="max-w-2xl font-display text-3xl leading-[1.05] tracking-[-0.02em] md:text-5xl">
              {t("shared.finalHeading")}
            </h2>
            <p className="mt-4 max-w-xl text-[color:var(--color-paper)]/80">
              {t("shared.finalBody")}
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-4">
              <Link
                href="/sign-up/employer"
                className="inline-flex min-h-12 items-center gap-2 rounded-[var(--radius-pill)] bg-[color:var(--color-accent)] px-6 py-3 text-sm font-medium text-[color:var(--color-ink)] transition-transform hover:-translate-y-0.5"
              >
                {t("shared.ctaRegister")}
                <ArrowUpRight className="size-4" aria-hidden="true" />
              </Link>
              <Link
                href={(kind === "employers" ? "/recruiters" : "/employers") as never}
                className="text-sm text-[color:var(--color-paper)]/85 underline-offset-4 hover:text-[color:var(--color-accent)] hover:underline"
              >
                {kind === "employers" ? t("shared.toRecruiters") : t("shared.toEmployers")}
              </Link>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}

function CountList({
  label,
  rows,
}: {
  label: string;
  rows: Array<{ key: string; href: string; name: string; note: string | null; count: string }>;
}) {
  return (
    <div>
      <h3 className="text-[0.7rem] uppercase tracking-[0.22em] text-[color:var(--color-ink-soft)]">
        {label}
      </h3>
      <ul className="mt-3 border-t-2 border-[color:var(--color-ink)]">
        {rows.map((r) => (
          <li key={r.key} className="border-b border-[color:var(--color-hairline)]">
            <Link
              href={r.href as never}
              className="group flex min-h-12 items-baseline justify-between gap-4 py-3"
            >
              <span className="min-w-0">
                <span className="font-display text-lg text-[color:var(--color-ink)] group-hover:text-[color:var(--color-brand-strong)]">
                  {r.name}
                </span>
                {r.note && (
                  <span className="ml-2 text-xs text-[color:var(--color-ink-soft)]">
                    {r.note}
                  </span>
                )}
              </span>
              <span className="font-display text-xl tabular text-[color:var(--color-brand-strong)]">
                {r.count}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 text-[0.7rem] uppercase tracking-[0.24em] text-[color:var(--color-brand-strong)]">
      <SAChevron variant="mark" className="size-3" />
      {children}
    </div>
  );
}

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mt-3 max-w-3xl font-display text-3xl leading-[1.05] tracking-[-0.02em] md:text-4xl">
      {children}
    </h2>
  );
}

function PillLink({
  href,
  children,
  primary = false,
}: {
  href: string;
  children: React.ReactNode;
  primary?: boolean;
}) {
  return (
    <Link
      href={href as never}
      className={
        primary
          ? "inline-flex items-center gap-2 rounded-[var(--radius-pill)] border border-[color:var(--color-ink)] bg-[color:var(--color-ink)] px-6 py-3 text-sm font-medium text-[color:var(--color-surface)] shadow-press transition-transform hover:-translate-y-0.5"
          : "inline-flex items-center gap-2 rounded-[var(--radius-pill)] border-2 border-[color:var(--color-ink)] px-6 py-3 text-sm font-medium text-[color:var(--color-ink)] transition-colors hover:bg-[color:var(--color-ink)] hover:text-[color:var(--color-surface)]"
      }
    >
      {children}
      {primary && <ArrowUpRight className="size-4" aria-hidden="true" />}
    </Link>
  );
}
