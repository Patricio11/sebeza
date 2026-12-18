/**
 * Read side of /admin/security. Callers MUST have passed verifyAdmin().
 * NOT a "use server" module.
 */

import "server-only";
import { and, desc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { getSetting } from "@/lib/admin/settings";
import { configuredIpHeaders } from "@/lib/rate-limit/ip-headers";
import vercelConfig from "@/vercel.json";
import {
  SECURITY_EVENT_KINDS,
  type SecurityEventKind,
  type SecuritySeverity,
} from "./events";
import { rateLimitStoreName } from "@/lib/rate-limit";
import { privateOutboundAllowed } from "@/lib/security/outbound";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** Filter groups offered as chips on the page. */
export const EVENT_GROUPS = {
  all: { label: "Everything", kinds: null },
  attacks: {
    label: "Attack signals",
    kinds: [
      "auth.signin.failed",
      "auth.signin.throttled",
      "auth.signin.suspended",
      "auth.2fa.failed",
      "auth.2fa.locked",
      "authz.denied",
      "cron.unauthorized",
    ],
  },
  signin: {
    label: "Sign-in",
    kinds: [
      "auth.signin.failed",
      "auth.signin.throttled",
      "auth.signin.suspended",
      "auth.admin.signin",
    ],
  },
  secondFactor: {
    label: "Second factor",
    kinds: ["auth.2fa.failed", "auth.2fa.locked", "auth.2fa.error"],
  },
  access: { label: "Refused access", kinds: ["authz.denied", "cron.unauthorized"] },
  probes: { label: "Scanner probes", kinds: ["probe.scanner"] },
  admin: { label: "Admin sign-ins", kinds: ["auth.admin.signin"] },
} as const satisfies Record<
  string,
  { label: string; kinds: readonly SecurityEventKind[] | null }
>;

export type EventGroup = keyof typeof EVENT_GROUPS;

export function isEventGroup(value: string | undefined): value is EventGroup {
  return typeof value === "string" && value in EVENT_GROUPS;
}

export interface SecurityEventRow {
  id: string;
  kind: string;
  label: string;
  severity: SecuritySeverity;
  firstAt: Date;
  lastAt: Date;
  count: number;
  ip: string | null;
  userAgent: string | null;
  path: string | null;
  actorUserId: string | null;
  actorEmail: string | null;
  meta: Record<string, unknown> | null;
}

export interface PostureCheck {
  key: string;
  label: string;
  status: "ok" | "warn" | "fail";
  detail: string;
}

export interface CronHeartbeat {
  path: string;
  schedule: string;
  lastRanAt: Date | null;
  overdue: boolean;
}

function labelFor(kind: string): string {
  return (
    (SECURITY_EVENT_KINDS as Record<string, { label: string }>)[kind]?.label ??
    kind
  );
}

async function totalsSince(since: Date): Promise<Record<string, number>> {
  const rows = await getDb()
    .select({
      kind: schema.securityEvents.kind,
      total: sql<number>`COALESCE(SUM(${schema.securityEvents.count}), 0)::int`,
    })
    .from(schema.securityEvents)
    .where(gt(schema.securityEvents.lastAt, since))
    .groupBy(schema.securityEvents.kind);
  return Object.fromEntries(rows.map((r) => [r.kind, r.total]));
}

function sum(map: Record<string, number>, kinds: readonly string[]): number {
  return kinds.reduce((n, k) => n + (map[k] ?? 0), 0);
}

/** Rough "how often should this have run" from a 5-field cron line. */
function expectedIntervalMs(schedule: string): number {
  const dayOfWeek = schedule.trim().split(/\s+/)[4] ?? "*";
  return dayOfWeek === "*" ? DAY : 7 * DAY;
}

export async function securityOverview(opts: {
  group: EventGroup;
  limit: number;
}) {
  const db = getDb();
  const now = Date.now();
  const kinds = EVENT_GROUPS[opts.group].kinds;

  const [
    last24h,
    last7d,
    eventRows,
    sourceRows,
    heartbeatRows,
    adminRows,
    adminSessionRows,
    errorRows,
    errorCountRows,
    twoFactorEnforced,
  ] = await Promise.all([
    totalsSince(new Date(now - DAY)),
    totalsSince(new Date(now - 7 * DAY)),
    db
      .select({
        id: schema.securityEvents.id,
        kind: schema.securityEvents.kind,
        severity: schema.securityEvents.severity,
        firstAt: schema.securityEvents.firstAt,
        lastAt: schema.securityEvents.lastAt,
        count: schema.securityEvents.count,
        ip: schema.securityEvents.ip,
        userAgent: schema.securityEvents.userAgent,
        path: schema.securityEvents.path,
        actorUserId: schema.securityEvents.actorUserId,
        actorEmail: schema.appUser.email,
        meta: schema.securityEvents.meta,
      })
      .from(schema.securityEvents)
      .leftJoin(
        schema.appUser,
        eq(schema.appUser.id, schema.securityEvents.actorUserId),
      )
      .where(
        kinds
          ? inArray(schema.securityEvents.kind, [...kinds])
          : // "Everything" leaves out the two housekeeping kinds, which
            // have their own panels and would bury the signal.
            sql`${schema.securityEvents.kind} NOT IN ('cron.ok', 'auth.2fa.challenge')`,
      )
      .orderBy(desc(schema.securityEvents.lastAt))
      .limit(opts.limit),
    db
      .select({
        ip: schema.securityEvents.ip,
        total: sql<number>`SUM(${schema.securityEvents.count})::int`,
        kinds: sql<string[]>`ARRAY_AGG(DISTINCT ${schema.securityEvents.kind})`,
        lastAt: sql<Date>`MAX(${schema.securityEvents.lastAt})`,
      })
      .from(schema.securityEvents)
      .where(
        and(
          gt(schema.securityEvents.lastAt, new Date(now - 7 * DAY)),
          sql`${schema.securityEvents.ip} IS NOT NULL`,
          sql`${schema.securityEvents.kind} NOT IN ('cron.ok', 'auth.admin.signin', 'auth.2fa.challenge')`,
        ),
      )
      .groupBy(schema.securityEvents.ip)
      .orderBy(desc(sql`SUM(${schema.securityEvents.count})`))
      .limit(10),
    db
      .select({
        path: schema.securityEvents.path,
        lastAt: sql<Date>`MAX(${schema.securityEvents.lastAt})`,
      })
      .from(schema.securityEvents)
      .where(eq(schema.securityEvents.kind, "cron.ok"))
      .groupBy(schema.securityEvents.path),
    db
      .select({
        id: schema.appUser.id,
        email: schema.appUser.email,
        twoFactorEnabled: schema.appUser.twoFactorEnabled,
      })
      .from(schema.appUser)
      .where(
        and(
          eq(schema.appUser.role, "admin"),
          isNull(schema.appUser.deletedAt),
          isNull(schema.appUser.suspendedAt),
        ),
      ),
    db
      .select({
        id: schema.session.id,
        email: schema.appUser.email,
        ip: schema.session.ipAddress,
        userAgent: schema.session.userAgent,
        createdAt: schema.session.createdAt,
        expiresAt: schema.session.expiresAt,
      })
      .from(schema.session)
      .innerJoin(schema.appUser, eq(schema.appUser.id, schema.session.userId))
      .where(
        and(
          eq(schema.appUser.role, "admin"),
          gt(schema.session.expiresAt, new Date(now)),
        ),
      )
      .orderBy(desc(schema.session.createdAt))
      .limit(25),
    db.execute(
      sql`SELECT id, at, digest, message, path, method, kind FROM runtime_errors ORDER BY at DESC LIMIT 15`,
    ),
    db.execute(
      sql`SELECT COUNT(*)::int AS n FROM runtime_errors WHERE at > now() - interval '24 hours'`,
    ),
    getSetting<boolean>("feature_flag_2fa_enforced"),
  ]);

  const events: SecurityEventRow[] = eventRows.map((r) => ({
    ...r,
    label: labelFor(r.kind),
    severity: r.severity as SecuritySeverity,
    meta: (r.meta as Record<string, unknown> | null) ?? null,
  }));

  // ── Scheduled jobs ────────────────────────────────────────────────────
  const lastRun = new Map<string, Date>();
  for (const r of heartbeatRows) {
    if (r.path) lastRun.set(r.path, new Date(r.lastAt));
  }
  const crons: CronHeartbeat[] = vercelConfig.crons.map((c) => {
    const lastRanAt = lastRun.get(c.path) ?? null;
    // Overdue = more than one expected interval plus two hours of grace.
    const overdue =
      !lastRanAt ||
      now - lastRanAt.getTime() > expectedIntervalMs(c.schedule) + 2 * HOUR;
    return { path: c.path, schedule: c.schedule, lastRanAt, overdue };
  });
  const cronsNeverSeen = crons.filter((c) => !c.lastRanAt).length;
  const cronsOverdue = crons.filter((c) => c.overdue).length;

  // ── Posture checks ────────────────────────────────────────────────────
  const adminsWithout2fa = adminRows.filter((a) => !a.twoFactorEnabled);
  const secretLen = (name: string) => (process.env[name] ?? "").length;
  const authUrl = process.env.BETTER_AUTH_URL ?? "";
  const isProd = process.env.NODE_ENV === "production";

  const posture: PostureCheck[] = [
    {
      key: "admin-2fa",
      label: "Every admin account has two-factor sign-in",
      status: adminsWithout2fa.length === 0 ? "ok" : "fail",
      detail:
        adminsWithout2fa.length === 0
          ? `${adminRows.length} admin account(s), all enrolled.`
          : `${adminsWithout2fa.length} of ${adminRows.length} admin account(s) not enrolled: ${adminsWithout2fa.map((a) => a.email).join(", ")}.`,
    },
    {
      key: "employer-2fa",
      label: "Two-factor required for employer and government accounts",
      status: twoFactorEnforced ? "ok" : "warn",
      detail: twoFactorEnforced
        ? "Enforced by the platform setting."
        : "Off. Employers can reveal seeker contact details with a password alone. Switch on \"2FA enforced\" in Platform settings.",
    },
    {
      key: "cron-secret",
      label: "Scheduled-job secret is set",
      status:
        secretLen("CRON_SECRET") >= 32
          ? "ok"
          : secretLen("CRON_SECRET") > 0
            ? "warn"
            : "fail",
      detail:
        secretLen("CRON_SECRET") === 0
          ? "CRON_SECRET is missing, so every scheduled job is refused. Erased accounts are not being hard-deleted, invitations are not expiring, reminders are not going out."
          : secretLen("CRON_SECRET") < 32
            ? "Set, but shorter than 32 characters. Use a long random value."
            : "Set.",
    },
    {
      key: "cron-heartbeat",
      label: "Scheduled jobs are actually running",
      status: cronsOverdue === 0 ? "ok" : cronsNeverSeen === crons.length ? "fail" : "warn",
      detail:
        cronsOverdue === 0
          ? `All ${crons.length} jobs ran inside their expected window.`
          : cronsNeverSeen === crons.length
            ? `None of the ${crons.length} jobs has reported in since this page started recording. Check the scheduler.`
            : `${cronsOverdue} of ${crons.length} jobs are overdue. See the table below.`,
    },
    {
      key: "auth-secret",
      label: "Session signing secret is strong",
      status: secretLen("BETTER_AUTH_SECRET") >= 32 ? "ok" : "fail",
      detail:
        secretLen("BETTER_AUTH_SECRET") >= 32
          ? "Set, 32 characters or longer."
          : "BETTER_AUTH_SECRET is missing or shorter than 32 characters. Sessions could be forged.",
    },
    {
      key: "invite-secret",
      label: "Invitation signing secret is strong",
      status: secretLen("SEBENZA_INVITE_SIGNING_SECRET") >= 32 ? "ok" : "warn",
      detail:
        secretLen("SEBENZA_INVITE_SIGNING_SECRET") >= 32
          ? "Set, 32 characters or longer."
          : "SEBENZA_INVITE_SIGNING_SECRET is missing or short.",
    },
    {
      key: "encryption-key",
      label: "Field encryption key is present",
      status: secretLen("SEBENZA_ENCRYPTION_KEY") >= 40 ? "ok" : "fail",
      detail:
        secretLen("SEBENZA_ENCRYPTION_KEY") >= 40
          ? "Set."
          : "SEBENZA_ENCRYPTION_KEY is missing or malformed. ID numbers, phone numbers and integration credentials cannot be protected.",
    },
    {
      key: "https",
      label: "Public address is HTTPS",
      status: authUrl.startsWith("https://") ? "ok" : isProd ? "fail" : "warn",
      detail: authUrl
        ? `BETTER_AUTH_URL is ${authUrl}.`
        : "BETTER_AUTH_URL is not set; links in emails will point at localhost.",
    },
    {
      key: "e2e-hatch",
      label: "Test-only escape hatch is off",
      status: process.env.SEBENZA_E2E_HTTP === "1" ? "fail" : "ok",
      detail:
        process.env.SEBENZA_E2E_HTTP === "1"
          ? "SEBENZA_E2E_HTTP=1 is set: admin two-factor is not hard-required and the browser is not told to upgrade to HTTPS. Remove it."
          : "Not set.",
    },
    {
      key: "email-transport",
      label: "Email is really being sent",
      status:
        process.env.EMAIL_TRANSPORT === "console" && isProd ? "warn" : "ok",
      detail:
        process.env.EMAIL_TRANSPORT === "console"
          ? "EMAIL_TRANSPORT=console: unless an email integration is enabled on the Integrations page, mail (including password-reset links) is written to the server log instead of sent."
          : `Transport: ${process.env.EMAIL_TRANSPORT ?? "set on the Integrations page"}.`,
    },
    {
      key: "rate-limit-store",
      label: "Rate limits are shared across app processes",
      status: rateLimitStoreName() === "db" ? "ok" : isProd ? "warn" : "ok",
      detail:
        rateLimitStoreName() === "db"
          ? "Counts are kept in the database, so they hold across processes and restarts."
          : "Counts are kept in this process's memory. Fine for one process; with two, each allows the full budget. Unset SEBENZA_RATE_LIMIT_STORE to use the database.",
    },
    {
      key: "private-outbound",
      label: "Server refuses internal addresses as endpoints",
      status: privateOutboundAllowed() ? "warn" : "ok",
      detail: privateOutboundAllowed()
        ? "SEBENZA_ALLOW_PRIVATE_OUTBOUND=1: an administrator can point the LLM, storage or mail endpoint at an internal address. Keep it only if you run one of those on the private network."
        : "LLM, storage and mail endpoints on loopback or private networks are refused.",
    },
    {
      key: "client-ip",
      label: "Client address is read from a proxy-set header",
      status: "ok",
      detail: `Reading ${configuredIpHeaders().join(", then ")}. The reverse proxy must overwrite this header, or rate limits can be dodged. Compare the addresses in the table below with your own.`,
    },
  ];

  const attackKinds = EVENT_GROUPS.attacks.kinds;

  return {
    tiles: {
      failedSignIns24h: sum(last24h, ["auth.signin.failed"]),
      failedSignIns7d: sum(last7d, ["auth.signin.failed"]),
      throttled24h: sum(last24h, ["auth.signin.throttled"]),
      secondFactor24h: sum(last24h, ["auth.2fa.failed", "auth.2fa.locked", "auth.2fa.error"]),
      secondFactorLocks7d: sum(last7d, ["auth.2fa.locked"]),
      refused24h: sum(last24h, ["authz.denied", "cron.unauthorized"]),
      probes24h: sum(last24h, ["probe.scanner"]),
      probes7d: sum(last7d, ["probe.scanner"]),
      attackSignals24h: sum(last24h, attackKinds),
      errors24h: rowsOf<{ n: number }>(errorCountRows)[0]?.n ?? 0,
    },
    posture,
    events,
    sources: sourceRows.map((s) => ({
      ip: s.ip as string,
      total: s.total,
      kinds: (s.kinds ?? []).map(labelFor),
      lastAt: new Date(s.lastAt),
    })),
    crons,
    adminSessions: adminSessionRows,
    runtimeErrors: rowsOf<{
      id: string;
      at: Date | string;
      digest: string | null;
      message: string;
      path: string;
      method: string;
      kind: string | null;
    }>(errorRows),
  };
}

/** The two drivers return raw-query results in different shapes. */
function rowsOf<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  const rows = (result as { rows?: unknown }).rows;
  return Array.isArray(rows) ? (rows as T[]) : [];
}

export type SecurityOverview = Awaited<ReturnType<typeof securityOverview>>;
