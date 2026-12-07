import { setRequestLocale, getTranslations } from "next-intl/server";
import { DashboardMasthead } from "@/components/layout/DashboardMasthead";
import { OrgVerificationBanner } from "@/components/layout/OrgVerificationBanner";
import { verifyEmployer } from "@/lib/auth/dal";
import { loadSavedSearches } from "@/lib/employer/saved-searches";
import { SavedSearchesManager } from "@/components/feature/employer/SavedSearchesManager";
import { getMyOrgRole } from "@/lib/employer/vacancies";
import { canEditVacancies } from "@/lib/employer/vacancies-types";

export default async function SavedSearchesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const session = await verifyEmployer();
  const t = await getTranslations("employerDash.savedSearches");
  const tOuter = await getTranslations("employerDash");

  const [initial, role] = await Promise.all([
    loadSavedSearches(),
    getMyOrgRole(),
  ]);
  const canEdit = canEditVacancies(role);

  return (
    <DashboardMasthead
      role="employer"
      pageEyebrow="Reusable filters"
      pageTitle={t("title")}
      pageSubtitle={t("subtitle")}
      banner={
        session.verification !== "verified" ? (
          <OrgVerificationBanner
            message={tOuter("orgUnverifiedBanner")}
            cta={tOuter("orgUnverifiedCta")}
          />
        ) : null
      }
    >
      <SavedSearchesManager initial={initial} locale={locale} canEdit={canEdit} />
    </DashboardMasthead>
  );
}
