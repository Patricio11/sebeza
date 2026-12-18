/**
 * Security event recorder. Feeds /admin/security.
 *
 * NOT a "use server" module: nothing here may become a public endpoint.
 *
 * Design constraints, all deliberate:
 *  - Never throws and never slows the request path: a failed write is
 *    logged and dropped. Recording an attack must not become an outage.
 *  - Bounded: one row per (kind, source, subject, hour), repeats bump a
 *    counter. On top of that a per-process budget drops writes past
 *    WRITE_BUDGET_PER_MINUTE, so a flood cannot turn the recorder into
 *    its own denial of service.
 *  - No email addresses, no passwords, no request bodies. The subject is
 *    a truncated hash. The source IP is kept in the clear because an
 *    operator needs the address to block it; rows expire after 90 days.
 */

import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { headers as nextHeaders } from "next/headers";
import { lt, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { securityEvents } from "@/db/schema";
import { clientIpFromHeaders } from "@/lib/rate-limit/ip-headers";

export const SECURITY_EVENT_KINDS = {
  "auth.signin.failed": { label: "Failed sign-in", severity: "low" },
  "auth.signin.throttled": { label: "Sign-in blocked by rate limit", severity: "medium" },
  "auth.signin.suspended": { label: "Sign-in to a suspended or erased account", severity: "medium" },
  "auth.2fa.challenge": { label: "Password accepted, second factor pending", severity: "info" },
  "auth.2fa.failed": { label: "Wrong second-factor code", severity: "medium" },
  "auth.2fa.locked": { label: "Second factor locked after repeated failures", severity: "high" },
  "auth.2fa.error": { label: "Second-factor check broke on the server (not a wrong code)", severity: "high" },
  "auth.admin.signin": { label: "Admin signed in", severity: "info" },
  "authz.denied": { label: "Signed-in user refused a workspace", severity: "medium" },
  "cron.unauthorized": { label: "Unauthorised call to a scheduled job", severity: "medium" },
  "cron.ok": { label: "Scheduled job ran", severity: "info" },
  "probe.scanner": { label: "Scanner probe for a file this app does not have", severity: "low" },
} as const;

export type SecurityEventKind = keyof typeof SECURITY_EVENT_KINDS;
export type SecuritySeverity = "info" | "low" | "medium" | "high";

export const SECURITY_EVENT_RETENTION_DAYS = 90;
const WRITE_BUDGET_PER_MINUTE = 240;
const PURGE_EVERY_MS = 6 * 60 * 60 * 1000;

let windowStart = 0;
let windowWrites = 0;
let droppedSinceLog = 0;
let lastPurge = 0;

export interface SecurityEventInput {
  kind: SecurityEventKind;
  /** Overrides the kind's default severity. */
  severity?: SecuritySeverity;
  ip?: string | null;
  userAgent?: string | null;
  path?: string | null;
  actorUserId?: string | null;
  /** Already-hashed subject (use `subjectHashFor`). Never a raw email. */
  subjectHash?: string | null;
  meta?: Record<string, unknown>;
}

/** Truncated SHA-256 of an email or other identifier. */
export function subjectHashFor(value: string): string {
  return createHash("sha256")
    .update(value.trim().toLowerCase())
    .digest("hex")
    .slice(0, 24);
}

function withinBudget(now: number): boolean {
  if (now - windowStart >= 60_000) {
    if (droppedSinceLog > 0) {
      console.warn(
        `[security] dropped ${droppedSinceLog} event write(s) over the per-minute budget`,
      );
      droppedSinceLog = 0;
    }
    windowStart = now;
    windowWrites = 0;
  }
  if (windowWrites >= WRITE_BUDGET_PER_MINUTE) {
    droppedSinceLog += 1;
    return false;
  }
  windowWrites += 1;
  return true;
}

/**
 * Record one event. Safe to `void`: resolves even when the write fails.
 */
export async function recordSecurityEvent(
  input: SecurityEventInput,
): Promise<void> {
  try {
    const now = Date.now();
    if (!withinBudget(now)) return;

    const def = SECURITY_EVENT_KINDS[input.kind];
    const hour = Math.floor(now / 3_600_000);
    const ip = input.ip?.slice(0, 45) ?? null;
    const subject = input.subjectHash ?? input.actorUserId ?? "";
    // Scheduled-job rows are keyed by path so each job keeps its own
    // heartbeat; everything else is keyed by source and subject.
    const scope = input.kind.startsWith("cron.") ? (input.path ?? "") : subject;
    const dedupeKey = createHash("sha256")
      .update(`${input.kind}|${ip ?? ""}|${scope}|${hour}`)
      .digest("hex")
      .slice(0, 40);

    const db = getDb();
    await db
      .insert(securityEvents)
      .values({
        id: `sev_${randomUUID()}`,
        dedupeKey,
        kind: input.kind,
        severity: input.severity ?? def.severity,
        ip,
        userAgent: input.userAgent?.slice(0, 300) ?? null,
        path: input.path?.split("?")[0]?.slice(0, 300) ?? null,
        actorUserId: input.actorUserId ?? null,
        subjectHash: input.subjectHash ?? null,
        meta: input.meta ?? null,
      })
      .onConflictDoUpdate({
        target: securityEvents.dedupeKey,
        set: {
          count: sql`${securityEvents.count} + 1`,
          lastAt: sql`now()`,
          path: sql`excluded.path`,
        },
      });

    if (now - lastPurge > PURGE_EVERY_MS) {
      lastPurge = now;
      const cutoff = new Date(
        now - SECURITY_EVENT_RETENTION_DAYS * 24 * 60 * 60 * 1000,
      );
      await db.delete(securityEvents).where(lt(securityEvents.lastAt, cutoff));
    }
  } catch (e) {
    console.error("[security] event write failed (non-fatal):", e);
  }
}

/**
 * Record an event for the CURRENT request, filling source address, user
 * agent and (when the caller has none) path from the request headers.
 */
export async function recordRequestSecurityEvent(
  input: Omit<SecurityEventInput, "ip" | "userAgent">,
): Promise<void> {
  let ip: string | null = null;
  let userAgent: string | null = null;
  try {
    const h = await nextHeaders();
    ip = clientIpFromHeaders(h);
    userAgent = h.get("user-agent");
  } catch {
    // No request context (unit test, cron helper): record without it.
  }
  await recordSecurityEvent({ ...input, ip, userAgent });
}

/** Same, from a raw `Request` (route handlers, Better Auth hooks). */
export async function recordSecurityEventFromRequest(
  request: { headers: { get(name: string): string | null }; url?: string } | null | undefined,
  input: Omit<SecurityEventInput, "ip" | "userAgent">,
): Promise<void> {
  let path = input.path ?? null;
  if (!path && request?.url) {
    try {
      path = new URL(request.url).pathname;
    } catch {
      path = null;
    }
  }
  await recordSecurityEvent({
    ...input,
    path,
    ip: request ? clientIpFromHeaders(request.headers) : null,
    userAgent: request?.headers.get("user-agent") ?? null,
  });
}

/** Test-only: reset the in-process budget and purge clock. */
export function __resetSecurityEventBudgetForTests(): void {
  windowStart = 0;
  windowWrites = 0;
  droppedSinceLog = 0;
  lastPurge = 0;
}
