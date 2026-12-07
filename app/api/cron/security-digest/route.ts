/**
 * 2026-12-07 (security audit, C14): daily security digest.
 *
 * Emails every administrator a short summary of the last 24 hours of
 * security events, but ONLY when something crossed a threshold
 * (lib/security/digest.ts). Quiet days send nothing.
 *
 * Auth: `isAuthorizedCron` (Bearer ${CRON_SECRET}), fail-closed.
 */

import { NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";

import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { isAuthorizedCron } from "@/lib/cron/auth";
import { sendEmail } from "@/lib/email/send";
import { securityDigestEmail } from "@/lib/email/templates/security-digest";
import { buildSecurityDigest } from "@/lib/security/digest";

export async function GET(request: Request) {
  const auth = isAuthorizedCron(request);
  if (!auth.ok) return auth.response;

  try {
    const digest = await buildSecurityDigest();
    if (!digest.worthSending) {
      return NextResponse.json({ ok: true, sent: 0, reason: "quiet" });
    }

    const admins = await getDb()
      .select({ email: schema.appUser.email })
      .from(schema.appUser)
      .where(
        and(eq(schema.appUser.role, "admin"), isNull(schema.appUser.deletedAt)),
      );
    const mail = securityDigestEmail(digest);
    const results = await Promise.allSettled(
      admins.map((a) =>
        sendEmail({ to: a.email, subject: mail.subject, html: mail.html }),
      ),
    );
    const sent = results.filter((r) => r.status === "fulfilled").length;
    return NextResponse.json({
      ok: true,
      sent,
      failed: results.length - sent,
      lines: digest.lines.length,
    });
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error("[cron/security-digest] failed:", e);
    return NextResponse.json(
      { ok: false, message: "Digest failed." },
      { status: 500 },
    );
  }
}
