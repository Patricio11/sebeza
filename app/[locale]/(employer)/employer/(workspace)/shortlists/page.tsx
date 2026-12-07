import { setRequestLocale, getTranslations } from "next-intl/server";
import { DashboardMasthead } from "@/components/layout/DashboardMasthead";
import { OrgVerificationBanner } from "@/components/layout/OrgVerificationBanner";
import { verifyEmployer } from "@/lib/auth/dal";
import { loadPools } from "@/lib/employer/shortlists";
import { ShortlistsManager } from "@/components/feature/employer/ShortlistsManager";
import { getMyOrgRole } from "@/lib/employer/vacancies";
import { canEditVacancies } from "@/lib/employer/vacancies-types";

export default async function ShortlistsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const session = await verifyEmployer();
  const t = await getTranslations("employerDash.shortlists");
  const tOuter = await getTranslations("employerDash");

  const [initial, role] = await Promise.all([loadPools(), getMyOrgRole()]);
  const canEdit = canEditVacancies(role);

  return (
    <DashboardMasthead
      role="employer"
      pageEyebrow="Curated"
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
      <ShortlistsManager initial={initial} canEdit={canEdit} />
    </DashboardMasthead>
  );
}
