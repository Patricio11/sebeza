/**
 * 2026-12-07 (security audit, C14): the daily security digest.
 *
 * /admin/security only helps if somebody opens it. This builds a short
 * summary of the last 24 hours so the scheduled job can email the
 * administrators WHEN there is something to act on, and stay silent
 * otherwise (an email every day is an email nobody reads).
 *
 * NOT a "use server" module.
 */

import "server-only";
import { gte, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { SECURITY_EVENT_KINDS, type SecurityEventKind } from "./events";

export interface DigestLine {
  kind: string;
  label: string;
  severity: string;
  /** Total attempts (rows carry a per-hour count). */
  attempts: number;
  /** Distinct source addresses. */
  sources: number;
}

export interface SecurityDigest {
  since: Date;
  /** Kinds an administrator should look at, most serious first. */
  lines: DigestLine[];
  /** Background noise, reported as one number each. */
  failedSignIns: number;
  scannerProbes: number;
  /** Addresses behind the notable lines, busiest first. */
  topSources: Array<{ ip: string; attempts: number }>;
  /** False when nothing crossed a threshold: send no email. */
  worthSending: boolean;
}

/** Any occurrence of these is worth an administrator's attention. */
const NOTABLE: readonly SecurityEventKind[] = [
  "auth.2fa.error",
  "auth.2fa.locked",
  "auth.2fa.failed",
  "auth.signin.throttled",
  "auth.signin.suspended",
  "authz.denied",
  "cron.unauthorized",
];
/** Plain failed sign-ins are normal (typos). A burst is not. */
export const FAILED_SIGNIN_ALERT_AT = 50;

const SEVERITY_RANK: Record<string, number> = { high: 0, medium: 1, low: 2, info: 3 };

export function summariseDigest(
  since: Date,
  rows: Array<{ kind: string; attempts: number; sources: number }>,
  topSources: Array<{ ip: string; attempts: number }>,
): SecurityDigest {
  const byKind = new Map(rows.map((r) => [r.kind, r]));
  const lines: DigestLine[] = [];
  for (const kind of NOTABLE) {
    const r = byKind.get(kind);
    if (!r || r.attempts <= 0) continue;
    const def = SECURITY_EVENT_KINDS[kind];
    lines.push({
      kind,
      label: def.label,
      severity: def.severity,
      attempts: r.attempts,
      sources: r.sources,
    });
  }
  const failedSignIns = byKind.get("auth.signin.failed")?.attempts ?? 0;
  if (failedSignIns >= FAILED_SIGNIN_ALERT_AT) {
    lines.push({
      kind: "auth.signin.failed",
      label: "Unusually many failed sign-ins",
      severity: "medium",
      attempts: failedSignIns,
      sources: byKind.get("auth.signin.failed")?.sources ?? 0,
    });
  }
  lines.sort(
    (a, b) =>
      (SEVERITY_RANK[a.severity] ?? 9) - (SEVERITY_RANK[b.severity] ?? 9) ||
      b.attempts - a.attempts,
  );
  return {
    since,
    lines,
    failedSignIns,
    scannerProbes: byKind.get("probe.scanner")?.attempts ?? 0,
    topSources,
    worthSending: lines.length > 0,
  };
}

export async function buildSecurityDigest(
  since: Date = new Date(Date.now() - 24 * 60 * 60 * 1000),
): Promise<SecurityDigest> {
  const db = getDb();
  const rows = await db
    .select({
      kind: schema.securityEvents.kind,
      attempts: sql<number>`coalesce(sum(${schema.securityEvents.count}), 0)::int`,
      sources: sql<number>`count(distinct ${schema.securityEvents.ip})::int`,
    })
    .from(schema.securityEvents)
    .where(gte(schema.securityEvents.lastAt, since))
    .groupBy(schema.securityEvents.kind);

  const notable = new Set<string>(NOTABLE);
  const sourceRows = await db
    .select({
      ip: schema.securityEvents.ip,
      kind: schema.securityEvents.kind,
      attempts: sql<number>`coalesce(sum(${schema.securityEvents.count}), 0)::int`,
    })
    .from(schema.securityEvents)
    .where(gte(schema.securityEvents.lastAt, since))
    .groupBy(schema.securityEvents.ip, schema.securityEvents.kind);
  const perIp = new Map<string, number>();
  for (const r of sourceRows) {
    if (!r.ip || !notable.has(r.kind)) continue;
    perIp.set(r.ip, (perIp.get(r.ip) ?? 0) + Number(r.attempts));
  }
  const topSources = [...perIp]
    .map(([ip, attempts]) => ({ ip, attempts }))
    .sort((a, b) => b.attempts - a.attempts)
    .slice(0, 5);

  return summariseDigest(
    since,
    rows.map((r) => ({
      kind: r.kind,
      attempts: Number(r.attempts),
      sources: Number(r.sources),
    })),
    topSources,
  );
}
