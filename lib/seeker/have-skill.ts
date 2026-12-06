"use server";

/**
 * "I already have this" on the Career compass (2026-12-06).
 *
 * Most seekers list few or no skills, so the compass kept telling people
 * to "learn" things they do every day. One tap now puts the skill on the
 * profile instead of on a to-do list.
 *
 * Honesty contract: the row is the same self-attested claim the profile
 * editor writes (provenance default), at level 3 ("I can do normal tasks
 * on my own"), and the button tells the seeker so. It never touches an
 * existing row, so a level the seeker chose is never overwritten.
 */

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { verifyRole } from "@/lib/auth/dal";
import { logAccess } from "@/lib/audit";
import { refreshProfileCompleteness } from "@/lib/profile/completeness-internal";
import { MAX_PROFILE_SKILLS } from "@/lib/profile/skills-draft";

const DEFAULT_PROFICIENCY = 3;

export type HaveSkillResult =
  { ok: true; added: boolean } | { ok: false; message: string };

export async function markSkillAlreadyHeld(
  skillSlug: string,
): Promise<HaveSkillResult> {
  const me = await verifyRole("seeker");
  if (
    typeof skillSlug !== "string" ||
    !/^[a-z0-9][a-z0-9-]{0,79}$/.test(skillSlug)
  ) {
    return { ok: false, message: "That skill could not be added." };
  }

  const db = getDb();
  const [profile] = await db
    .select({ id: schema.profiles.id, handle: schema.profiles.handle })
    .from(schema.profiles)
    .where(eq(schema.profiles.userId, me.id))
    .limit(1);
  if (!profile) {
    return { ok: false, message: "Finish setting up your profile first." };
  }

  // The LIVE taxonomy decides what is a skill, never a constant list.
  const [skill] = await db
    .select({ slug: schema.skills.slug })
    .from(schema.skills)
    .where(eq(schema.skills.slug, skillSlug))
    .limit(1);
  if (!skill) {
    return { ok: false, message: "That skill could not be added." };
  }

  const [existing] = await db
    .select({ slug: schema.profileSkills.skillSlug })
    .from(schema.profileSkills)
    .where(
      and(
        eq(schema.profileSkills.profileId, profile.id),
        eq(schema.profileSkills.skillSlug, skillSlug),
      ),
    )
    .limit(1);
  if (existing) return { ok: true, added: false };

  const [countRow] = await db
    .select({ n: sql<number>`COUNT(*)::int` })
    .from(schema.profileSkills)
    .where(eq(schema.profileSkills.profileId, profile.id));
  if ((countRow?.n ?? 0) >= MAX_PROFILE_SKILLS) {
    return {
      ok: false,
      message: `You can list up to ${MAX_PROFILE_SKILLS} skills. Remove one on your profile first.`,
    };
  }

  await db
    .insert(schema.profileSkills)
    .values({
      profileId: profile.id,
      skillSlug,
      proficiency: DEFAULT_PROFICIENCY,
    })
    .onConflictDoNothing();

  // Skills feed completeness; every feeding save recomputes it.
  await refreshProfileCompleteness(db, profile.id);

  await logAccess({
    kind: "profile.skills.update",
    actor: me.id,
    subject: profile.id,
    meta: { via: "compass_have", skill: skillSlug },
  });

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/profile");
  revalidatePath("/dashboard/grow");
  revalidatePath(`/p/${profile.handle}`);
  return { ok: true, added: true };
}
