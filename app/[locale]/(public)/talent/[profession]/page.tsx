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
import {
  getTalentDirectory,
  type DirectoryProfession,
} from "@/db/queries/talent-directory";
import { dataProvider } from "@/lib/data/provider";
import { getSetting } from "@/lib/admin/settings";
import { localeAlternates } from "@/lib/seo";

/**
 * `/talent/<profession>`: the people who list one type of work as
 * their headline profession. Exists only for professions in the
 * approved catalogue with at least DIRECTORY_MIN searchable people;
 * anything else is a 404. Same redacted public cards as /search, and
 * listing them is not logged as employer demand.
 */

const LISTED = 12;

interface Props {
  params: Promise<{ locale: string; profession: string }>;
}

async function findProfession(slug: string): Promise<{
  profession: DirectoryProfession | null;
  others: DirectoryProfession[];
}> {
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return { profession: null, others: [] };
  try {
    const directory = await getTalentDirectory();
    return {
      profession: directory.professions.find((p) => p.slug === slug) ?? null,
      others: directory.professions.filter((p) => p.slug !== slug),
    };
  } catch {
    return { profession: null, others: [] };
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, profession: slug } = await params;
  const { profession } = await findProfession(slug);
  if (!profession) return { title: "Talent", robots: { index: false, follow: true } };
  const t = await getTranslations({ locale, namespace: "talent" });
  const examples = profession.towns
    .slice(0, 3)
    .map((town) => town.cityLabel)
    .join(", ");
  const vars = {
    profession: profession.label,
    count: profession.count,
    examples: examples || "South Africa",
  };
  return {
    title: t("professionMetaTitle", vars),
    description: t("professionMetaDescription", vars),
    alternates: localeAlternates(`/talent/${profession.slug}`),
  };
}

export const revalidate = 300;

export default async function TalentProfessionPage({ params }: Props) {
  const { locale, profession: slug } = await params;
  setRequestLocale(locale);
  const { profession, others } = await findProfession(slug);
  if (!profession) notFound();

  const t = await getTranslations("talent");
  const [result, verificationVisible] = await Promise.all([
    dataProvider.searchProfiles(
      { profession: profession.label },
      { recordEvent: false, limit: LISTED },
    ),
    getSetting<boolean>("feature_flag_verification_badges_visible"),
  ]);
  const searchHref = `/search?profession=${encodeURIComponent(profession.label)}`;
  const nfmt = new Intl.NumberFormat(locale);

  return (
    <>
      <SiteHeader />
      <main id="main" className="bg-[color:var(--color-paper)]">
        <section className="border-b-2 border-[color:var(--color-ink)] bg-[color:var(--color-surface)]">
          <div className="mx-auto max-w-[1320px] px-5 py-12 md:px-10 md:py-16">
            <DirectoryEyebrow>{t("professionEyebrow")}</DirectoryEyebrow>
            <h1 className="mt-4 max-w-3xl font-display text-4xl leading-[1.04] tracking-[-0.02em] md:text-5xl">
              {t("professionH1", {
                count: profession.count,
                profession: profession.label,
              })}
            </h1>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-[color:var(--color-ink-soft)]">
              {t("professionLead")}
            </p>
            <div className="mt-7">
              <SeeAllLink href={searchHref}>
                {t("seeAllProfession", { count: nfmt.format(profession.count) })}
              </SeeAllLink>
            </div>
          </div>
        </section>

        <div className="mx-auto grid max-w-[1320px] gap-12 px-5 py-12 md:px-10 md:py-16 lg:grid-cols-[minmax(0,1fr)_300px]">
          <section aria-labelledby="profession-people">
            <div id="profession-people">
              <DirectoryHeading>{t("somePeopleProfession")}</DirectoryHeading>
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
            {profession.count > result.profiles.length && (
              <div className="mt-7">
                <SeeAllLink href={searchHref}>
                  {t("seeAllProfession", { count: nfmt.format(profession.count) })}
                </SeeAllLink>
              </div>
            )}
          </section>

          <aside className="space-y-10">
            {profession.towns.length > 0 && (
              <div>
                <h2 className="text-[0.7rem] uppercase tracking-[0.22em] text-[color:var(--color-ink-soft)]">
                  {t("whereTheyAre")}
                </h2>
                <div className="mt-3">
                  <CountLinkList
                    rows={profession.towns.slice(0, 10).map((town) => ({
                      key: town.citySlug,
                      href: `/search?province=${town.provinceSlug}&city=${town.citySlug}&profession=${encodeURIComponent(profession.label)}`,
                      name: town.cityLabel,
                      count: nfmt.format(town.count),
                    }))}
                  />
                </div>
              </div>
            )}
            {others.length > 0 && (
              <div>
                <h2 className="text-[0.7rem] uppercase tracking-[0.22em] text-[color:var(--color-ink-soft)]">
                  {t("moreWork")}
                </h2>
                <div className="mt-3">
                  <CountLinkList
                    rows={others.slice(0, 8).map((o) => ({
                      key: o.slug,
                      href: `/talent/${o.slug}`,
                      name: o.label,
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
              title: t("seekerTitleProfession"),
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
