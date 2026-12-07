import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { AudienceLanding } from "@/components/feature/audience/AudienceLanding";
import { localeAlternates } from "@/lib/seo";

/** Public, indexable front door for recruitment agencies. See AudienceLanding. */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "audience.meta" });
  return {
    title: t("recruitersTitle"),
    description: t("recruitersDescription"),
    alternates: localeAlternates("/recruiters"),
  };
}

// Live register counts: refresh every 5 minutes, like /marketing.
export const revalidate = 300;

export default async function RecruitersPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <AudienceLanding kind="recruiters" locale={locale} />;
}
