import { setRequestLocale } from "next-intl/server";
import { DashboardMasthead } from "@/components/layout/DashboardMasthead";
import { verifyAdmin } from "@/lib/auth/dal";
import { listLearningPathsAdmin } from "@/db/queries/learning-paths";
import {
  LearningPathsManager,
  type AdminPathDto,
} from "@/components/feature/admin/LearningPathsManager";
import { CatalogDraftsPanel } from "@/components/feature/admin/CatalogDraftsPanel";
import { listCatalogDrafts } from "@/lib/admin/catalog-drafts";
import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { listLearningCoverageGaps } from "@/db/queries/learning-coverage";
import { canonicaliseSkillLabels } from "@/lib/learning/skill-labels";

/**
 * Phase 18.2 ("Living Learning Catalog")  the editorial admin surface. Curate
 * the SA-grounded learning-path catalog seekers see on the Career Compass:
 * re-verify paths (so links don't rot), edit, remove + restore. The weekly
 * freshness cron nudges admins here when paths go 90+ days unverified.
 */
export default async function AdminLearningPathsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  await verifyAdmin();

  const [rows, skills, coverage] = await Promise.all([
    listLearningPathsAdmin(),
    getDb()
      .select({ slug: schema.skills.slug, label: schema.skills.label })
      .from(schema.skills),
    listLearningCoverageGaps(),
  ]);
  const paths: AdminPathDto[] = rows.map(({ row, stale }) => ({
    id: row.id,
    title: row.title,
    provider: row.provider,
    providerKind: row.providerKind,
    cost: row.cost,
    costNote: row.costNote,
    outcome: row.outcome,
    durationWeeks: row.durationWeeks,
    unlocksSkills: row.unlocksSkills,
    unlinkedSkills: canonicaliseSkillLabels(row.unlocksSkills, skills)
      .unmatched,
    national: row.national,
    url: row.url,
    sebenzaReviewed: row.sebenzaReviewed,
    lastVerifiedAt: row.lastVerifiedAt
      ? row.lastVerifiedAt.toISOString()
      : null,
    reviewCount: row.reviewCount,
    recommendCount: row.recommendCount,
    deleted: row.deletedAt != null,
    stale,
  }));

  return (
    <DashboardMasthead
      role="admin"
      pageEyebrow="Catalog"
      pageTitle="Learning paths"
      pageSubtitle="Curate the learning-path catalog seekers see on the Career Compass. Re-verify paths so links don't rot, edit details, and remove ones that have closed."
    >
      {/* 2026-08 (COMPASS_FUEL_PLAN B)  AI-drafted, admin-approved growth. */}
      <CatalogDraftsPanel
        skills={skills}
        drafts={await listCatalogDrafts()}
        coverage={coverage}
      />
      <LearningPathsManager paths={paths} skills={skills} />
    </DashboardMasthead>
  );
}
