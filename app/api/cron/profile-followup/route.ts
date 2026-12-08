/**
 * 2026-12-09: the one automatic follow-up about an unfinished profile.
 *
 * Ten days after the day-after nudge, a profile that is STILL missing
 * what an employer reads first (photo, summary, three skills, town)
 * gets one more message naming exactly what is missing. Never a third.
 *
 * Only for nudges sent since 2026-12-09: earlier nudges promised to be
 * the only reminder, and that promise is kept
 * (lib/seeker/profile-followup.ts).
 *
 * Idempotency: `profiles.profile_followup_sent_at` (migration 0088),
 * shared with the admin town update, so nobody receives both.
 *
 * Auth: `isAuthorizedCron` (Bearer ${CRON_SECRET}), fail-closed.
 */

import { NextResponse } from "next/server";

import { isAuthorizedCron } from "@/lib/cron/auth";
import { loadProfileGapRows } from "@/db/queries/profile-gaps";
import { autoFollowupDue, sendProfileFollowup } from "@/lib/seeker/profile-followup";

const MAX_PER_RUN = 300;

export async function GET(request: Request) {
  const auth = isAuthorizedCron(request);
  if (!auth.ok) return auth.response;

  const ranAt = new Date();
  try {
    const due = (await loadProfileGapRows())
      .filter((r) => autoFollowupDue(r, ranAt))
      .slice(0, MAX_PER_RUN);

    let sent = 0;
    for (const row of due) {
      try {
        if (await sendProfileFollowup({ row, at: ranAt, actor: "system" })) sent++;
      } catch (e) {
        // eslint-disable-next-line no-console
        console.error(`[cron.profile-followup] failed for ${row.profileId}:`, e);
      }
    }
    return NextResponse.json({
      ok: true,
      ranAt: ranAt.toISOString(),
      candidates: due.length,
      sent,
    });
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error("[cron.profile-followup] failed:", e);
    return NextResponse.json(
      { ok: false, message: "Follow-up job failed." },
      { status: 500 },
    );
  }
}
