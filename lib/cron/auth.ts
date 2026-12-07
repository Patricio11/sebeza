/**
 * Phase 8  Shared CRON_SECRET guard for /api/cron/* routes.
 *
 * Vercel Cron sets the `Authorization: Bearer ${CRON_SECRET}` header on
 * every scheduled invocation (per Vercel docs). We require it.
 *
 * `CRON_SECRET` must be set in env (`.env.local` for dev, Vercel project
 * env for prod). If unset we deliberately refuse all requests rather
 * than fail open.
 */

import "server-only";
import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { recordSecurityEventFromRequest } from "@/lib/security/events";

export function isAuthorizedCron(request: Request):
  | { ok: true }
  | { ok: false; response: NextResponse } {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    // eslint-disable-next-line no-console
    console.error("[cron] CRON_SECRET is not set, refusing all cron requests.");
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, message: "Cron secret not configured." },
        { status: 503 },
      ),
    };
  }
  const header = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  // Phase 26.6 (security audit)  constant-time compare so the secret can't
  // be recovered byte-by-byte through response timing. Length mismatch fails
  // immediately (length itself isn't a secret).
  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  const matches = a.length === b.length && timingSafeEqual(a, b);
  if (!matches) {
    // 2026-12-07: a wrong or missing secret on a job endpoint is someone
    // knocking. Fire-and-forget; the recorder never throws.
    void recordSecurityEventFromRequest(request, {
      kind: "cron.unauthorized",
      meta: { presented: header ? "wrong" : "none" },
    });
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, message: "Unauthorized." },
        { status: 401 },
      ),
    };
  }
  // Heartbeat (one row per job per hour) so /admin/security can show
  // when each scheduled job last ran. On Vercel the scheduler was the
  // platform; on the VPS it is a crontab that can silently stop.
  void recordSecurityEventFromRequest(request, { kind: "cron.ok" });
  return { ok: true };
}
