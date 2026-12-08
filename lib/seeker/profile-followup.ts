import "server-only";

import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { logAccess } from "@/lib/audit";
import { createNotification } from "@/lib/notifications/server";
import type { ProfileGapRow } from "@/db/queries/profile-gaps";
import { gapSentence } from "@/lib/seeker/profile-gaps";

/**
 * 2026-12-09: the ONE follow-up a profile may ever receive.
 *
 * The first nudge used to end "This is the only reminder we will send".
 * That sentence was removed on this date. The automatic job therefore
 * follows up only on nudges sent AFTER the change: nobody who was told
 * "only" hears from the job again. An administrator's town update is a
 * different message (news about their town) and a deliberate, human
 * decision made on /admin/outreach.
 */
export const NUDGE_PROMISE_ENDED_AT = new Date("2026-12-09T00:00:00Z");

/** The job waits this long after the first nudge. */
export const FOLLOWUP_AFTER_DAYS = 10;

/** A town update leaves the newest sign-ups alone. */
export const TOWN_UPDATE_MIN_AGE_HOURS = 24;

/** Shared gate: who may receive any follow-up at all. */
export function followupEligible(row: ProfileGapRow): boolean {
  return (
    row.gaps.length > 0 &&
    row.followupSentAt === null &&
    row.emailVerified &&
    !row.suspended
  );
}

export function autoFollowupDue(row: ProfileGapRow, now: Date): boolean {
  if (!followupEligible(row) || !row.nudgedAt) return false;
  if (row.nudgedAt < NUDGE_PROMISE_ENDED_AT) return false;
  return now.getTime() - row.nudgedAt.getTime() >= FOLLOWUP_AFTER_DAYS * 86_400_000;
}

export function townUpdateDue(row: ProfileGapRow, now: Date): boolean {
  return (
    followupEligible(row) &&
    now.getTime() - row.memberSince.getTime() >= TOWN_UPDATE_MIN_AGE_HOURS * 3_600_000
  );
}

/**
 * Mark, then notify. Marking first means a crash can cost one follow-up
 * but can never send two. Returns false when another run got there
 * first. `town` set = an administrator's town update.
 */
export async function sendProfileFollowup(input: {
  row: ProfileGapRow;
  at: Date;
  actor: string;
  town?: string;
}): Promise<boolean> {
  const { row, at, actor, town } = input;
  const marked = await getDb()
    .update(schema.profiles)
    .set({ profileFollowupSentAt: at })
    .where(
      and(
        eq(schema.profiles.id, row.profileId),
        isNull(schema.profiles.profileFollowupSentAt),
      ),
    )
    .returning({ id: schema.profiles.id });
  if (marked.length === 0) return false;

  const missing = gapSentence(row.gaps);
  await createNotification({
    userId: row.userId,
    kind: "profile.completeness.followup",
    title: town
      ? `Employers in ${town} are being invited to Sebenza`
      : "Your Sebenza profile is still missing a few things",
    body: town
      ? `We are introducing Sebenza to businesses in ${town}. When they search, they open profiles with a photo, a short summary and at least three skills first. Yours is still missing ${missing}. It takes about five minutes. This is the last reminder we will send about this.`
      : `Your profile is still missing ${missing}. Employers open profiles with a photo, a short summary and at least three skills first. It takes about five minutes. This is the last reminder we will send about this.`,
    link: "/dashboard/profile",
    meta: {
      profileId: row.profileId,
      completeness: row.completeness,
      missing: row.gaps,
      ...(town ? { town } : {}),
    },
  });
  await logAccess({
    kind: "profile.completeness.followup",
    actor,
    subject: row.profileId,
    meta: { missing: row.gaps, source: town ? "town_update" : "job", ...(town ? { town } : {}) },
  });
  return true;
}
