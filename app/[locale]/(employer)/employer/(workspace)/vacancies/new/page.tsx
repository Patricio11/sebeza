/**
 * Phase 9.8.1  Create vacancy page (`/employer/vacancies/new`).
 *
 * Server-rendered shell + client form island. Owners + Recruiters only;
 * Viewers get bounced to the list. Taxonomy fetched server-side so the
 * client form receives a stable list without re-fetching.
 */

import { setRequestLocale, getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { DashboardMasthead } from "@/components/layout/DashboardMasthead";
import { verifyEmployer } from "@/lib/auth/dal";
import {
  createVacancy,
  getMyOrgKind,
  getMyOrgRole,
  getMyVacancy,
} from "@/lib/employer/vacancies";
import { canEditVacancies } from "@/lib/employer/vacancies-types";
import {
  VacancyForm,
  type VacancyFormValue,
} from "@/components/feature/employer/vacancies/VacancyForm";
import { getProfessions, getSkills } from "@/lib/taxonomy/query";
import { PROVINCES } from "@/lib/mock/taxonomy";
import { HelpLink } from "@/components/feature/help/HelpLink";
import { safeInternalPath } from "@/lib/nav/safe-internal-path";
import { getSetting } from "@/lib/admin/settings";
import { listEmployerOptions } from "@/lib/profile/employment";

export const revalidate = 0;

export default async function NewVacancyPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ duplicateFrom?: string; returnTo?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const tv = await getTranslations("employerVacancies");
  const session = await verifyEmployer();

  const role = await getMyOrgRole();
  if (!canEditVacancies(role)) {
    redirect("/employer/vacancies");
  }

  // Phase 9.19 D7  Duplicate from existing. The button on the
  // vacancy list passes ?duplicateFrom=<id>; we load that vacancy
  // (org-scoped via getMyVacancy) and pre-fill the form. The new
  // vacancy is its own draft  saving doesn't touch the source row.
  // Title suffix " (copy)" so the editor knows which is which.
  const { duplicateFrom, returnTo } = await searchParams;
  // Phase 29.5  the /search invite funnel's create-vacancy detour. The
  // validated internal path (open-redirect guarded) becomes the form's
  // success destination, so the employer lands back on their search
  // results with `?invite=1` re-opening the selection dialog. Locale-
  // stripped by the caller; VacancyForm pushes it through the i18n
  // router which re-adds the prefix.
  const successRedirect = safeInternalPath(returnTo, "/employer/vacancies");
  // Phase 9.21  the form's `initial` prop accepts either the flat
  // VacancyFormValue shape OR a nested `seasonalWindow` object (read
  // shape). The duplicate-from-existing path uses the nested object
  // because the source is a VacancyRow.
  let initial:
    | (Partial<VacancyFormValue> & {
        seasonalWindow?: import("@/lib/mock/types").SeasonalWindow | null;
      })
    | undefined;
  let pageSubtitle = tv("newPage.subtitle");
  if (duplicateFrom) {
    const source = await getMyVacancy(duplicateFrom);
    if (source) {
      initial = {
        title: `${source.title} (copy)`,
        professionSlug: source.professionSlug,
        provinceSlug: source.provinceSlug,
        citySlug: source.citySlug,
        skillSlugs: source.skillSlugs,
        skillAnyOf: source.skillAnyOf,
        seniority: source.seniority,
        salaryBand: source.salaryBand,
        description: source.description,
        documentsRequired: source.documentsRequired,
        inviteExpiryDays: source.inviteExpiryDays,
        workAvailability: source.workAvailability,
        minYearsExperience: source.minYearsExperience,
        minNqfLevel: source.minNqfLevel,
        // Phase 9.21  the form widens `initial` to accept either the
        // nested `seasonalWindow` object (this path  source is a
        // VacancyRow) or the three flat fields. Passing the nested
        // object keeps this duplicate-from-existing intact for
        // seasonal vacancies.
        seasonalWindow: source.seasonalWindow,
      };
      pageSubtitle = tv("newPage.duplicateSubtitle", { source: source.title });
    }
  }

  // Phase 23.4  live catalogues (skills table is the authority; admin-added
  // + canonicalized skills appear immediately).
  const [professions, skills] = await Promise.all([
    getProfessions(),
    getSkills(),
  ]);

  // Phase 34  Self Apply (ship-dark master flag).
  const selfApplyFeatureOn = await getSetting<boolean>(
    "feature_flag_vacancy_self_apply",
  );

  // 2026-08-22  agency client picker (docs/RECRUITER_CLIENT_PLAN.md).
  const orgKind = await getMyOrgKind();
  const clientOptions =
    orgKind === "recruitment_agency" ? await listEmployerOptions("") : [];

  return (
    <DashboardMasthead
      role="employer"
      pageEyebrow={session.name ?? "Employer workspace"}
      pageTitle={initial ? tv("newPage.duplicateTitle") : tv("newPage.title")}
      pageSubtitle={pageSubtitle}
    >
      {/* Phase 10.1  in-context help deep-link (D6). */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <HelpLink slug="creating-a-vacancy" label="How to create a vacancy" />
        <HelpLink slug="match-requirements" label="Match requirements explained" />
        <HelpLink slug="vacancy-snapshot-on-invites" label="What seekers see on invites" />
      </div>
      <div className="rounded-[var(--radius-md)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] p-5 md:p-8">
        <VacancyForm
          initial={initial}
          professions={professions}
          provinces={PROVINCES}
          skills={skills}
          // Phase 9.19  scope the sessionStorage draft per source so
          // duplicating two different vacancies doesn't bleed drafts.
          draftId={duplicateFrom ? `duplicate-${duplicateFrom}` : "new"}
          selfApplyFeatureOn={selfApplyFeatureOn}
          orgKind={orgKind}
          clientOptions={clientOptions}
          onSubmit={async (value) => {
            "use server";
            const res = await createVacancy(value);
            return res.ok
              ? { ok: true }
              : { ok: false, message: res.message };
          }}
          redirectTo={successRedirect}
          submitLabel={tv("form.create")}
        />
      </div>
    </DashboardMasthead>
  );
}
