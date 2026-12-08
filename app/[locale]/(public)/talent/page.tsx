import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { SiteHeader } from "@/components/layout/SiteHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";
import {
  AudienceDoors,
  CountLinkList,
  DirectoryEyebrow,
  DirectoryHeading,
  SeeAllLink,
} from "@/components/feature/talent/DirectoryParts";
import { getTalentDirectory, type TalentDirectory } from "@/db/queries/talent-directory";
import { localeAlternates } from "@/lib/seo";

/**
 * `/talent`: the hub of the public talent directory. Lists every town
 * and type of work that has enough searchable people to deserve its
 * own page (DIRECTORY_MIN), with live head counts. This is the page
 * that links the town and profession pages together for crawlers and
 * for an employer who wants to see where Sebenza is strong.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "talent" });
  return {
    title: t("indexMetaTitle"),
    description: t("indexMetaDescription"),
    alternates: localeAlternates("/talent"),
  };
}

export const revalidate = 300;

export default async function TalentDirectoryPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("talent");
  const tShared = await getTranslations("audience.shared");

  let directory: TalentDirectory = { total: 0, towns: [], professions: [] };
  try {
    directory = await getTalentDirectory();
  } catch {
    // Register unreachable: render the honest empty state below.
  }
  const empty = directory.towns.length === 0 && directory.professions.length === 0;

  return (
    <>
      <SiteHeader />
      <main id="main" className="bg-[color:var(--color-paper)]">
        <section className="border-b-2 border-[color:var(--color-ink)] bg-[color:var(--color-surface)]">
          <div className="mx-auto max-w-[1320px] px-5 py-12 md:px-10 md:py-16">
            <DirectoryEyebrow>{t("indexEyebrow")}</DirectoryEyebrow>
            <h1 className="mt-4 max-w-3xl font-display text-4xl leading-[1.04] tracking-[-0.02em] md:text-5xl">
              {t("indexH1")}
            </h1>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-[color:var(--color-ink-soft)]">
              {empty ? t("empty") : t("indexLead", { count: directory.total })}
            </p>
            {empty && (
              <div className="mt-7">
                <SeeAllLink href="/search">{tShared("ctaSearch")}</SeeAllLink>
              </div>
            )}
          </div>
        </section>

        {!empty && (
          <div className="mx-auto max-w-[1320px] space-y-14 px-5 py-12 md:px-10 md:py-16">
            {directory.towns.length > 0 && (
              <section aria-labelledby="directory-towns">
                <div id="directory-towns">
                  <DirectoryHeading>{t("townsHeading")}</DirectoryHeading>
                </div>
                <div className="mt-5">
                  <CountLinkList
                    columns={2}
                    rows={directory.towns.map((town) => ({
                      key: town.citySlug,
                      href: `/talent/in/${town.citySlug}`,
                      name: town.cityLabel,
                      note: town.provinceLabel,
                      count: t("people", { count: town.count }),
                    }))}
                  />
                </div>
              </section>
            )}
            {directory.professions.length > 0 && (
              <section aria-labelledby="directory-work">
                <div id="directory-work">
                  <DirectoryHeading>{t("professionsHeading")}</DirectoryHeading>
                </div>
                <div className="mt-5">
                  <CountLinkList
                    columns={2}
                    rows={directory.professions.map((p) => ({
                      key: p.slug,
                      href: `/talent/${p.slug}`,
                      name: p.label,
                      count: t("people", { count: p.count }),
                    }))}
                  />
                </div>
              </section>
            )}
          </div>
        )}

        <div className="mx-auto max-w-[1320px] px-5 pb-16 md:px-10">
          <AudienceDoors
            employer={{
              title: t("employerTitle"),
              body: t("employerBody"),
              cta: t("employerCta"),
            }}
            seeker={{
              title: t("seekerTitleHub"),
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
