import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { SiteHeader } from "@/components/layout/SiteHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { TalentRosterItem } from "@/components/ui/TalentRosterItem";
import {
  AudienceDoors,
  CountLinkList,
  DirectoryEyebrow,
  DirectoryHeading,
  SeeAllLink,
} from "@/components/feature/talent/DirectoryParts";
import { Link } from "@/i18n/navigation";
import { getTalentDirectory, type DirectoryTown } from "@/db/queries/talent-directory";
import { dataProvider } from "@/lib/data/provider";
import { getSetting } from "@/lib/admin/settings";
import { localeAlternates } from "@/lib/seo";

/**
 * `/talent/in/<town>`: the people in one town who chose to be found.
 * Exists only for towns in the taxonomy with at least DIRECTORY_MIN
 * searchable people (anything else is the not-found screen with a
 * noindex tag, so no thin page and no page built around one or two
 * individuals). Rows are the same
 * redacted public cards /search shows; listing them here is not logged
 * as employer demand (`recordEvent: false`).
 */

const LISTED = 12;

interface Props {
  params: Promise<{ locale: string; city: string }>;
}

async function findTown(citySlug: string): Promise<{
  town: DirectoryTown | null;
  others: DirectoryTown[];
}> {
  if (!/^[a-z0-9-]{1,60}$/.test(citySlug)) return { town: null, others: [] };
  try {
    const directory = await getTalentDirectory();
    return {
      town: directory.towns.find((t) => t.citySlug === citySlug) ?? null,
      others: directory.towns.filter((t) => t.citySlug !== citySlug),
    };
  } catch {
    return { town: null, others: [] };
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, city } = await params;
  const { town } = await findTown(city);
  if (!town) return { title: "Talent", robots: { index: false, follow: true } };
  const t = await getTranslations({ locale, namespace: "talent" });
  const examples = town.professions
    .slice(0, 3)
    .map((p) => p.label)
    .join(", ");
  const vars = {
    town: town.cityLabel,
    province: town.provinceLabel,
    count: town.count,
    examples: examples || town.provinceLabel,
  };
  return {
    title: t("townMetaTitle", vars),
    description: t("townMetaDescription", vars),
    alternates: localeAlternates(`/talent/in/${town.citySlug}`),
  };
}

export const revalidate = 300;

export default async function TalentTownPage({ params }: Props) {
  const { locale, city } = await params;
  setRequestLocale(locale);
  const { town, others } = await findTown(city);
  if (!town) notFound();

  const t = await getTranslations("talent");
  const [result, verificationVisible] = await Promise.all([
    dataProvider.searchProfiles(
      { province: town.provinceSlug, city: town.citySlug },
      { recordEvent: false, limit: LISTED },
    ),
    getSetting<boolean>("feature_flag_verification_badges_visible"),
  ]);
  const searchHref = `/search?province=${town.provinceSlug}&city=${town.citySlug}`;
  const nfmt = new Intl.NumberFormat(locale);

  return (
    <>
      <SiteHeader />
      <main id="main" className="bg-[color:var(--color-paper)]">
        <section className="border-b-2 border-[color:var(--color-ink)] bg-[color:var(--color-surface)]">
          <div className="mx-auto max-w-[1320px] px-5 py-12 md:px-10 md:py-16">
            <DirectoryEyebrow>
              {t("townEyebrow", { province: town.provinceLabel })}
            </DirectoryEyebrow>
            <h1 className="mt-4 max-w-3xl font-display text-4xl leading-[1.04] tracking-[-0.02em] md:text-5xl">
              {t("townH1", { count: town.count, town: town.cityLabel })}
            </h1>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-[color:var(--color-ink-soft)]">
              {t("townLead")}
            </p>
            <div className="mt-7">
              <SeeAllLink href={searchHref}>
                {t("seeAllTown", {
                  count: nfmt.format(town.count),
                  town: town.cityLabel,
                })}
              </SeeAllLink>
            </div>
          </div>
        </section>

        <div className="mx-auto grid max-w-[1320px] gap-12 px-5 py-12 md:px-10 md:py-16 lg:grid-cols-[minmax(0,1fr)_300px]">
          <section aria-labelledby="town-people">
            <div id="town-people">
              <DirectoryHeading>
                {t("somePeopleTown", { town: town.cityLabel })}
              </DirectoryHeading>
            </div>
            <ol className="mt-5 border-t border-[color:var(--color-hairline)]">
              {result.profiles.map((p) => (
                <li key={p.handle}>
                  <TalentRosterItem
                    profile={p}
                    locale={locale}
                    verificationVisible={verificationVisible}
                  />
                </li>
              ))}
            </ol>
            {town.count > result.profiles.length && (
              <div className="mt-7">
                <SeeAllLink href={searchHref}>
                  {t("seeAllTown", {
                    count: nfmt.format(town.count),
                    town: town.cityLabel,
                  })}
                </SeeAllLink>
              </div>
            )}
          </section>

          <aside className="space-y-10">
            {town.professions.length > 0 && (
              <div>
                <h2 className="text-[0.7rem] uppercase tracking-[0.22em] text-[color:var(--color-ink-soft)]">
                  {t("whatTheyDo")}
                </h2>
                <div className="mt-3">
                  <CountLinkList
                    rows={town.professions.slice(0, 10).map((p) => ({
                      key: p.slug,
                      href: `/search?province=${town.provinceSlug}&city=${town.citySlug}&profession=${encodeURIComponent(p.label)}`,
                      name: p.label,
                      count: nfmt.format(p.count),
                    }))}
                  />
                </div>
              </div>
            )}
            {others.length > 0 && (
              <div>
                <h2 className="text-[0.7rem] uppercase tracking-[0.22em] text-[color:var(--color-ink-soft)]">
                  {t("moreTowns")}
                </h2>
                <div className="mt-3">
                  <CountLinkList
                    rows={others.slice(0, 8).map((o) => ({
                      key: o.citySlug,
                      href: `/talent/in/${o.citySlug}`,
                      name: o.cityLabel,
                      count: nfmt.format(o.count),
                    }))}
                  />
                </div>
              </div>
            )}
            <Link
              href={"/talent" as never}
              className="inline-flex min-h-11 items-center text-sm font-medium text-[color:var(--color-brand-strong)] hover:underline"
            >
              {t("backToDirectory")}
            </Link>
          </aside>
        </div>

        <div className="mx-auto max-w-[1320px] px-5 pb-16 md:px-10">
          <AudienceDoors
            employer={{
              title: t("employerTitle"),
              body: t("employerBody"),
              cta: t("employerCta"),
            }}
            seeker={{
              title: t("seekerTitleTown", { town: town.cityLabel }),
              body: t("seekerBody"),
              cta: t("seekerCta"),
            }}
          />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
