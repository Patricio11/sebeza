import "server-only";

import { verifyAdmin } from "@/lib/auth/dal";
import { loadProfileGapRows, type ProfileGapRow } from "@/db/queries/profile-gaps";
import { getTalentDirectory } from "@/db/queries/talent-directory";
import { townUpdateDue } from "@/lib/seeker/profile-followup";
import { SITE_URL } from "@/lib/seo";
import type { GapKey } from "@/lib/seeker/profile-gaps";

/**
 * 2026-12-09: /admin/outreach. Before the founder walks into a business
 * in a town, this answers: how many people are there, how many profiles
 * are fit to show an employer, and who still needs help finishing.
 */

export interface OutreachTownSummary {
  citySlug: string;
  cityLabel: string;
  provinceLabel: string | null;
  people: number;
  /** Photo, summary, three skills and a town: fit to show an employer. */
  ready: number;
  thin: number;
}

export interface OutreachThinRow {
  userId: string;
  displayName: string;
  profession: string | null;
  completeness: number;
  memberSince: string;
  gaps: GapKey[];
  emailVerified: boolean;
  followupSentAt: string | null;
}

export interface OutreachTownDetail extends OutreachTownSummary {
  /** People an employer can find today (searchability consent granted). */
  searchable: number;
  professions: Array<{ label: string; count: number }>;
  thinRows: OutreachThinRow[];
  /** How many a town update would reach right now. */
  updateReach: number;
  leafletUrl: string;
}

/** The link behind the leaflet's QR code. `visit` is read by channelOf. */
export function leafletTargetUrl(citySlug: string): string {
  const qs = new URLSearchParams({
    utm_source: "visit",
    utm_medium: "leaflet",
    utm_campaign: citySlug,
  });
  return `${SITE_URL}/talent/in/${citySlug}?${qs.toString()}`;
}

function summarise(rows: ProfileGapRow[]): OutreachTownSummary[] {
  const towns = new Map<string, OutreachTownSummary>();
  for (const r of rows) {
    if (!r.citySlug || !r.cityLabel) continue;
    const t =
      towns.get(r.citySlug) ??
      ({
        citySlug: r.citySlug,
        cityLabel: r.cityLabel,
        provinceLabel: r.provinceLabel,
        people: 0,
        ready: 0,
        thin: 0,
      } satisfies OutreachTownSummary);
    t.people += 1;
    if (r.gaps.length === 0) t.ready += 1;
    else t.thin += 1;
    towns.set(r.citySlug, t);
  }
  return [...towns.values()].sort(
    (a, b) => b.people - a.people || a.cityLabel.localeCompare(b.cityLabel),
  );
}

export async function outreachOverview(): Promise<{
  towns: OutreachTownSummary[];
  /** Profiles with no town, or a town outside the taxonomy list. */
  unplaced: number;
}> {
  await verifyAdmin();
  const rows = await loadProfileGapRows();
  return {
    towns: summarise(rows),
    unplaced: rows.filter((r) => !r.citySlug).length,
  };
}

export async function outreachTown(
  citySlug: string,
): Promise<OutreachTownDetail | null> {
  await verifyAdmin();
  const [rows, directory] = await Promise.all([
    loadProfileGapRows(),
    getTalentDirectory(),
  ]);
  const inTown = rows.filter((r) => r.citySlug === citySlug);
  const summary = summarise(inTown)[0];
  if (!summary) return null;

  const now = new Date();
  const dirTown = directory.towns.find((t) => t.citySlug === citySlug);
  const thinRows = inTown
    .filter((r) => r.gaps.length > 0)
    .sort((a, b) => b.gaps.length - a.gaps.length || a.displayName.localeCompare(b.displayName))
    .map((r) => ({
      userId: r.userId,
      displayName: r.displayName,
      profession: r.profession,
      completeness: r.completeness,
      memberSince: r.memberSince.toISOString(),
      gaps: r.gaps,
      emailVerified: r.emailVerified,
      followupSentAt: r.followupSentAt?.toISOString() ?? null,
    }));

  return {
    ...summary,
    searchable: dirTown?.count ?? 0,
    professions: (dirTown?.professions ?? [])
      .slice(0, 6)
      .map((p) => ({ label: p.label, count: p.count })),
    thinRows,
    updateReach: inTown.filter((r) => townUpdateDue(r, now)).length,
    leafletUrl: leafletTargetUrl(citySlug),
  };
}
