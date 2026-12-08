/**
 * 2026-12-08: the one "confirm your email" reminder.
 *
 * Sign-in needs a confirmed address and the sign-up link lasts 24 hours.
 * Someone who misses that single email is locked out with a dead link
 * and nothing prompting them to ask for a new one. A day after sign-up,
 * this job sends ONE reminder carrying a fresh link.
 *
 * Who gets it: an account that is still unconfirmed, between one and
 * seven days old, not erased, not suspended, never reminded, and not
 * already sent a link by an administrator.
 *
 * Who does not:
 *   - Accounts older than seven days. Those are a judgement call for a
 *     person, made on /admin/users ("Send confirmation link").
 *   - Addresses whose domain is a known typing slip ("gmail.co"). The
 *     mail would not reach the person, and a look-alike domain is owned
 *     by somebody else. An administrator corrects the address instead.
 *
 * Idempotency: `app_user.verification_reminded_at` (migration 0087),
 * marked BEFORE the send so a crash can never produce a second email.
 * If the mail transport refuses the message the marker is cleared, so
 * an outage does not silently use up everyone's one reminder.
 *
 * Auth: `isAuthorizedCron` (Bearer ${CRON_SECRET}), fail-closed.
 */

import { NextResponse } from "next/server";
import { and, asc, eq, gt, isNull, lt, ne } from "drizzle-orm";

import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { isAuthorizedCron } from "@/lib/cron/auth";
import { logAccess } from "@/lib/audit";
import { looksMistyped } from "@/lib/auth/email-typo";
import {
  sendVerificationReminder,
  WAITING_AFTER_DAYS,
} from "@/lib/auth/verification-reminder";

const MIN_AGE_HOURS = 24;
/** A backlog larger than this waits for tomorrow's run. */
const MAX_PER_RUN = 200;

export async function GET(request: Request) {
  const auth = isAuthorizedCron(request);
  if (!auth.ok) return auth.response;

  const ranAt = new Date();
  const newest = new Date(ranAt.valueOf() - MIN_AGE_HOURS * 60 * 60 * 1000);
  const oldest = new Date(ranAt.valueOf() - WAITING_AFTER_DAYS * 86_400_000);

  try {
    const db = getDb();
    const due = await db
      .select({ id: schema.appUser.id, email: schema.appUser.email })
      .from(schema.appUser)
      .where(
        and(
          eq(schema.appUser.emailVerified, false),
          ne(schema.appUser.role, "admin"),
          isNull(schema.appUser.deletedAt),
          isNull(schema.appUser.suspendedAt),
          isNull(schema.appUser.verificationRemindedAt),
          isNull(schema.appUser.verificationAdminSentAt),
          lt(schema.appUser.createdAt, newest),
          gt(schema.appUser.createdAt, oldest),
        ),
      )
      .orderBy(asc(schema.appUser.createdAt))
      .limit(MAX_PER_RUN);

    let sent = 0;
    let mistyped = 0;
    let failed = 0;
    for (const row of due) {
      if (looksMistyped(row.email)) {
        mistyped++;
        continue;
      }
      try {
        const marked = await db
          .update(schema.appUser)
          .set({ verificationRemindedAt: ranAt })
          .where(
            and(
              eq(schema.appUser.id, row.id),
              eq(schema.appUser.emailVerified, false),
              isNull(schema.appUser.verificationRemindedAt),
            ),
          )
          .returning({ id: schema.appUser.id });
        if (marked.length === 0) continue;

        const ok = await sendVerificationReminder({
          email: row.email,
          variant: "reminder",
          promiseOnce: true,
        });
        if (!ok) {
          failed++;
          await db
            .update(schema.appUser)
            .set({ verificationRemindedAt: null })
            .where(eq(schema.appUser.id, row.id));
          continue;
        }
        await logAccess({
          kind: "account.verification.reminder",
          actor: "system",
          subject: row.id,
        });
        sent++;
      } catch (e) {
        failed++;
        // eslint-disable-next-line no-console
        console.error(`[cron.verify-email-reminder] failed for ${row.id}:`, e);
      }
    }

    return NextResponse.json({
      ok: true,
      ranAt: ranAt.toISOString(),
      candidates: due.length,
      sent,
      mistyped,
      failed,
    });
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error("[cron.verify-email-reminder] failed:", e);
    return NextResponse.json(
      { ok: false, message: "Reminder job failed." },
      { status: 500 },
    );
  }
}
