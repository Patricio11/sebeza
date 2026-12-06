import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { SAChevron } from "@/components/ui/SAChevron";
import { localeAlternates, SOCIAL_LINKS, SUPPORT_EMAIL } from "@/lib/seo";

/**
 * /contact (2026-12-06). Before this page the platform had no contact
 * route at all: the landing page, footer and FAQ offered no way to reach
 * a person, and /contact returned 404.
 *
 * Deliberately NOT a form. A form is a new personal-information capture
 * surface (POPIA-First) and a spam target; every route here is a mailto
 * to the one inbox the team actually reads (SUPPORT_EMAIL in lib/seo).
 * Each card pre-fills a subject so the inbox can be triaged at a glance.
 *
 * Server-rendered, zero client JS of its own (No-Flash).
 */

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "contact.meta" });
  return {
    title: t("title"),
    description: t("description"),
    alternates: localeAlternates("/contact"),
  };
}

export default async function ContactPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("contact");

  const routes = [
    { key: "general", subject: "Sebenza: general question" },
    { key: "employers", subject: "Sebenza: employer or partner enquiry" },
    { key: "privacy", subject: "Sebenza: privacy request (POPIA / PAIA)" },
    { key: "report", subject: "Sebenza: report a scam or abuse" },
  ] as const;

  return (
    <>
      <SiteHeader />
      <main id="main" className="bg-[color:var(--color-paper)]">
        <header className="border-b-2 border-[color:var(--color-ink)] bg-[color:var(--color-surface)] py-12 md:py-16">
          <div className="mx-auto max-w-[820px] px-5 md:px-6">
            <div className="flex items-center gap-2 text-[0.7rem] uppercase tracking-[0.24em] text-[color:var(--color-brand-strong)]">
              <SAChevron variant="mark" className="size-3" />
              {t("eyebrow")}
            </div>
            <h1 className="mt-3 font-display text-4xl leading-tight md:text-6xl">
              {t("h1")}
            </h1>
            <p className="mt-4 max-w-2xl text-lg leading-relaxed text-[color:var(--color-ink-soft)]">
              {t("lead")}
            </p>
            <p className="mt-5">
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="font-display text-2xl break-all text-[color:var(--color-brand-strong)] underline underline-offset-4 hover:no-underline md:text-3xl"
              >
                {SUPPORT_EMAIL}
              </a>
            </p>
            <p className="mt-3 text-sm text-[color:var(--color-ink-soft)]">
              {t("responseTime")}
            </p>
          </div>
        </header>

        <div className="mx-auto max-w-[820px] px-5 py-12 md:px-6 md:py-16">
          <ul className="divide-y divide-[color:var(--color-hairline)] border-y border-[color:var(--color-hairline)]">
            {routes.map((r) => (
              <li
                key={r.key}
                className="flex flex-col gap-3 py-6 md:flex-row md:items-center md:justify-between md:gap-8"
              >
                <div className="min-w-0">
                  <h2 className="font-display text-xl leading-snug md:text-2xl">
                    {t(`${r.key}.title`)}
                  </h2>
                  <p className="mt-1 max-w-xl leading-relaxed text-[color:var(--color-ink-soft)]">
                    {t(`${r.key}.body`)}
                  </p>
                </div>
                <a
                  href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(r.subject)}`}
                  className="inline-flex shrink-0 items-center justify-center rounded-[var(--radius-pill)] border border-[color:var(--color-ink)] px-5 py-2.5 text-sm font-medium text-[color:var(--color-ink)] transition-colors hover:bg-[color:var(--color-ink)] hover:text-[color:var(--color-paper)]"
                >
                  {t("emailCta", { email: SUPPORT_EMAIL })}
                </a>
              </li>
            ))}
          </ul>

          {SOCIAL_LINKS.length > 0 && (
            <section className="mt-12">
              <h2 className="font-display text-xl leading-snug md:text-2xl">
                {t("social.title")}
              </h2>
              <p className="mt-1 max-w-xl leading-relaxed text-[color:var(--color-ink-soft)]">
                {t("social.body")}
              </p>
              <ul className="mt-4 flex flex-wrap gap-3">
                {SOCIAL_LINKS.map((s) => (
                  <li key={s.name}>
                    <a
                      href={s.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] border border-[color:var(--color-hairline)] px-4 py-2 text-sm font-medium text-[color:var(--color-ink)] transition-colors hover:border-[color:var(--color-ink)]"
                    >
                      {s.name}
                      <span aria-hidden="true">↗</span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <p className="mt-12 text-sm text-[color:var(--color-ink-soft)]">
            {t("operator")}
          </p>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
