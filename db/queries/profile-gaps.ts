import "server-only";

import { and, eq, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { PROVINCES } from "@/lib/mock/taxonomy";
import { citySlugFor, provinceSlugFor } from "@/lib/geo/canonical";
import { profileGaps, type GapKey } from "@/lib/seeker/profile-gaps";

/**
 * 2026-12-09: every live seeker profile with what it is still missing
 * (lib/seeker/profile-gaps.ts). Feeds the follow-up job and the admin
 * town outreach page.
 *
 * NOT guarded here: callers are a cron route (CRON_SECRET) and admin
 * loaders that call verifyAdmin() first. Never import this into a
 * public or employer path: it returns names of people who have not
 * necessarily consented to being searchable.
 *
 * One pass over the profiles table. Fine for thousands of rows; if the
 * register outgrows that, push the town filter into SQL.
 */
export interface ProfileGapRow {
  profileId: string;
  userId: string;
  displayName: string;
  profession: string | null;
  cityLabel: string | null;
  /** Taxonomy slug, or null when the town is not a taxonomy town. */
  citySlug: string | null;
  provinceLabel: string | null;
  completeness: number;
  memberSince: Date;
  nudgedAt: Date | null;
  followupSentAt: Date | null;
  emailVerified: boolean;
  suspended: boolean;
  gaps: GapKey[];
}

const skillCountSql = sql<number>`(
  (SELECT COUNT(*) FROM profile_skills ps WHERE ps.profile_id = ${schema.profiles.id})
  + (SELECT COUNT(*) FROM profile_skills_custom pc
       WHERE pc.profile_id = ${schema.profiles.id} AND pc.deleted_at IS NULL)
)::int`;

export async function loadProfileGapRows(): Promise<ProfileGapRow[]> {
  const rows = await getDb()
    .select({
      profileId: schema.profiles.id,
      userId: schema.profiles.userId,
      displayName: schema.profiles.displayName,
      profession: schema.profiles.profession,
      city: schema.profiles.city,
      province: schema.profiles.province,
      completeness: schema.profiles.completeness,
      memberSince: schema.profiles.memberSince,
      nudgedAt: schema.profiles.profileCompleteNotifiedAt,
      followupSentAt: schema.profiles.profileFollowupSentAt,
      hasPhoto: sql<boolean>`${schema.profiles.profilePhotoUrl} IS NOT NULL`,
      bio: schema.profiles.bio,
      skillCount: skillCountSql,
      emailVerified: schema.appUser.emailVerified,
      suspendedAt: schema.appUser.suspendedAt,
    })
    .from(schema.profiles)
    .innerJoin(schema.appUser, eq(schema.appUser.id, schema.profiles.userId))
    .where(
      and(
        isNull(schema.profiles.deletedAt),
        isNull(schema.appUser.deletedAt),
        eq(schema.appUser.role, "seeker"),
      ),
    );

  return rows.map((r) => {
    const provinceSlug = provinceSlugFor(r.province);
    const citySlug = provinceSlug ? citySlugFor(r.city, provinceSlug) : null;
    const province = PROVINCES.find((p) => p.slug === provinceSlug);
    const city = province?.cities.find((c) => c.slug === citySlug);
    return {
      profileId: r.profileId,
      userId: r.userId,
      displayName: r.displayName,
      profession: r.profession,
      cityLabel: city?.label ?? (r.city && r.city.trim() !== "" ? r.city : null),
      citySlug: city?.slug ?? null,
      provinceLabel: province?.label ?? null,
      completeness: r.completeness,
      memberSince: r.memberSince,
      nudgedAt: r.nudgedAt,
      followupSentAt: r.followupSentAt,
      emailVerified: r.emailVerified,
      suspended: r.suspendedAt !== null,
      gaps: profileGaps({
        hasPhoto: Boolean(r.hasPhoto),
        bio: r.bio,
        skillCount: Number(r.skillCount),
        city: r.city,
      }),
    };
  });
}
