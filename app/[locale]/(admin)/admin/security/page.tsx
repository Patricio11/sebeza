/**
 * 2026-12-07: System & security.
 *
 * One screen that answers "is anyone trying to get in, and is the
 * platform set up safely?". Three parts:
 *
 *   1. Posture: live checks of the settings that decide how exposed the
 *      platform is (admin two-factor, secrets, scheduled jobs, HTTPS).
 *   2. Attempts: failed and throttled sign-ins, wrong second-factor
 *      codes, refused workspace access, unauthorised job calls and
 *      scanner probes, with the source address so it can be blocked.
 *   3. System: admin sessions that are live right now, scheduled-job
 *      heartbeats, and recent server errors.
 *
 * Read-only. Data comes from `security_events` (lib/security/events.ts)
 * and is purged after 90 days.
 */

import Link from "next/link";
import { setRequestLocale } from "next-intl/server";
import {

  Bug,
  CheckCircle2,
  KeyRound,
  Radar,
  ShieldAlert,
  ShieldX,
  TriangleAlert,
  XCircle,
} from "lucide-react";
import { DashboardMasthead } from "@/components/layout/DashboardMasthead";
import { verifyAdmin } from "@/lib/auth/dal";
import { SECURITY_EVENT_RETENTION_DAYS } from "@/lib/security/events";
import {
  EVENT_GROUPS,
  isEventGroup,
  securityOverview,
  type EventGroup,
  type PostureCheck,
  type SecurityEventRow,
} from "@/lib/security/query";

const EVENT_LIMIT = 150;

export default async function SecurityPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ show?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  await verifyAdmin();

  const sp = await searchParams;
  const group: EventGroup = isEventGroup(sp.show) ? sp.show : "attacks";
  const data = await securityOverview({ group, limit: EVENT_LIMIT });

  const failing = data.posture.filter((c) => c.status === "fail").length;
  const warning = data.posture.filter((c) => c.status === "warn").length;

  return (
    <DashboardMasthead
      role="admin"
      pageEyebrow="System · who is knocking, and is the door locked"
      pageTitle="System & security"
      pageSubtitle={`Break-in attempts, risky settings and system health in one place. Events are kept for ${SECURITY_EVENT_RETENTION_DAYS} days.`}
    >
      {/* Headline tiles: the last 24 hours. */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Tile
          label="Failed sign-ins"
          value={data.tiles.failedSignIns24h}
          hint={`${data.tiles.failedSignIns7d} in 7 days`}
          icon={<KeyRound className="size-4" aria-hidden="true" />}
          tone={data.tiles.failedSignIns24h >= 50 ? "accent" : undefined}
        />
        <Tile
          label="Blocked by rate limit"
          value={data.tiles.throttled24h}
          hint="a source hit the sign-in ceiling"
          icon={<ShieldAlert className="size-4" aria-hidden="true" />}
          tone={data.tiles.throttled24h > 0 ? "accent" : undefined}
        />
        <Tile
          label="Wrong 2FA codes"
          value={data.tiles.secondFactor24h}
          hint={
            data.tiles.secondFactorLocks7d > 0
              ? `${data.tiles.secondFactorLocks7d} account lock(s) in 7 days`
              : "the password was already right"
          }
          icon={<ShieldX className="size-4" aria-hidden="true" />}
          tone={data.tiles.secondFactor24h > 0 ? "danger" : undefined}
        />
        <Tile
          label="Refused access"
          value={data.tiles.refused24h}
          hint="admin area or job endpoints"
          icon={<XCircle className="size-4" aria-hidden="true" />}
          tone={data.tiles.refused24h > 0 ? "accent" : undefined}
        />
        <Tile
          label="Scanner probes"
          value={data.tiles.probes24h}
          hint={`${data.tiles.probes7d} in 7 days · background noise`}
          icon={<Radar className="size-4" aria-hidden="true" />}
        />
      </section>
      <p className="mt-2 text-xs text-[color:var(--color-ink-soft)]">
        All five count the last 24 hours. Scanner probes are bots trying
        addresses that belong to other software; every public site gets them
        and they are answered with nothing. The ones to act on are wrong 2FA
        codes (someone has a real password) and refused access.
      </p>

      {/* Posture */}
      <SectionHeading
        title="Is the door locked?"
        note={
          failing > 0
            ? `${failing} thing(s) need fixing now${warning > 0 ? `, ${warning} worth a look` : ""}.`
            : warning > 0
              ? `Nothing critical. ${warning} worth a look.`
              : "Every check passes."
        }
      />
      <ul className="overflow-hidden rounded-[var(--radius-md)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)]">
        {data.posture.map((check) => (
          <PostureRow key={check.key} check={check} />
        ))}
      </ul>

      {/* Events */}
      <SectionHeading
        title="Attempts"
        note="Repeats from one source inside an hour are grouped into one row with a count."
      />
      <nav aria-label="Filter events" className="flex flex-wrap gap-2">
        {(Object.keys(EVENT_GROUPS) as EventGroup[]).map((key) => (
          <Link
            key={key}
            href={key === "attacks" ? "/admin/security" : `/admin/security?show=${key}`}
            aria-current={key === group ? "page" : undefined}
            className={
              key === group
                ? "inline-flex h-9 items-center rounded-[var(--radius-pill)] bg-[color:var(--color-ink)] px-4 text-xs font-medium text-[color:var(--color-paper)]"
                : "inline-flex h-9 items-center rounded-[var(--radius-pill)] border border-[color:var(--color-hairline)] px-4 text-xs font-medium hover:border-[color:var(--color-ink)]"
            }
          >
            {EVENT_GROUPS[key].label}
          </Link>
        ))}
      </nav>

      {data.events.length === 0 ? (
        <Empty>
          Nothing recorded for this filter. On a quiet day that is the
          expected state.
        </Empty>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-[var(--radius-md)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)]">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b-2 border-[color:var(--color-ink)] text-left text-[0.7rem] uppercase tracking-[0.18em] text-[color:var(--color-ink-soft)]">
                <th className="px-4 py-3 font-normal">Last seen (UTC)</th>
                <th className="px-4 py-3 font-normal">What happened</th>
                <th className="px-4 py-3 font-normal">Times</th>
                <th className="px-4 py-3 font-normal">Source address</th>
                <th className="px-4 py-3 font-normal">Details</th>
              </tr>
            </thead>
            <tbody>
              {data.events.map((event) => (
                <EventRow key={event.id} event={event} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data.events.length === EVENT_LIMIT && (
        <p className="mt-2 text-xs text-[color:var(--color-ink-soft)]">
          Showing the latest {EVENT_LIMIT}. Use a filter to narrow it down.
        </p>
      )}

      {/* Top sources */}
      <SectionHeading
        title="Noisiest sources, last 7 days"
        note="If one address keeps coming back, block it at the server firewall."
      />
      {data.sources.length === 0 ? (
        <Empty>No sources recorded yet.</Empty>
      ) : (
        <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)]">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b-2 border-[color:var(--color-ink)] text-left text-[0.7rem] uppercase tracking-[0.18em] text-[color:var(--color-ink-soft)]">
                <th className="px-4 py-3 font-normal">Source address</th>
                <th className="px-4 py-3 font-normal">Events</th>
                <th className="px-4 py-3 font-normal">Doing what</th>
                <th className="px-4 py-3 font-normal">Last seen (UTC)</th>
              </tr>
            </thead>
            <tbody>
              {data.sources.map((s) => (
                <tr key={s.ip} className="border-t border-[color:var(--color-hairline)] align-top">
                  <td className="px-4 py-3 font-mono text-xs">{s.ip}</td>
                  <td className="tabular px-4 py-3">{s.total}</td>
                  <td className="px-4 py-3 text-xs text-[color:var(--color-ink-soft)]">
                    {s.kinds.join(" · ")}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-[color:var(--color-ink-soft)]">
                    {stamp(s.lastAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Admin sessions */}
      <SectionHeading
        title="Admin sessions live right now"
        note="Every one of these should be you or a colleague. An address or device you do not recognise means change that password and reset its 2FA from Users."
      />
      {data.adminSessions.length === 0 ? (
        <Empty>No live admin sessions.</Empty>
      ) : (
        <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)]">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b-2 border-[color:var(--color-ink)] text-left text-[0.7rem] uppercase tracking-[0.18em] text-[color:var(--color-ink-soft)]">
                <th className="px-4 py-3 font-normal">Admin</th>
                <th className="px-4 py-3 font-normal">Signed in (UTC)</th>
                <th className="px-4 py-3 font-normal">Address</th>
                <th className="px-4 py-3 font-normal">Device</th>
              </tr>
            </thead>
            <tbody>
              {data.adminSessions.map((s) => (
                <tr key={s.id} className="border-t border-[color:var(--color-hairline)] align-top">
                  <td className="px-4 py-3 text-xs">{s.email}</td>
                  <td className="px-4 py-3 font-mono text-xs text-[color:var(--color-ink-soft)]">
                    {stamp(s.createdAt)}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">{s.ip || "not recorded"}</td>
                  <td className="max-w-xs px-4 py-3 text-xs text-[color:var(--color-ink-soft)]">
                    {device(s.userAgent)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Scheduled jobs */}
      <SectionHeading
        title="Scheduled jobs"
        note="Each job reports in when it runs. One that stops is a compliance problem: erased accounts are hard-deleted by a job."
      />
      <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)]">
        <table className="w-full min-w-[560px] text-sm">
          <thead>
            <tr className="border-b-2 border-[color:var(--color-ink)] text-left text-[0.7rem] uppercase tracking-[0.18em] text-[color:var(--color-ink-soft)]">
              <th className="px-4 py-3 font-normal">Job</th>
              <th className="px-4 py-3 font-normal">Schedule (UTC)</th>
              <th className="px-4 py-3 font-normal">Last ran (UTC)</th>
              <th className="px-4 py-3 font-normal">State</th>
            </tr>
          </thead>
          <tbody>
            {data.crons.map((c) => (
              <tr key={c.path} className="border-t border-[color:var(--color-hairline)]">
                <td className="px-4 py-2 font-mono text-xs">
                  {c.path.replace("/api/cron/", "")}
                </td>
                <td className="px-4 py-2 font-mono text-xs text-[color:var(--color-ink-soft)]">
                  {c.schedule}
                </td>
                <td className="px-4 py-2 font-mono text-xs text-[color:var(--color-ink-soft)]">
                  {c.lastRanAt ? stamp(c.lastRanAt) : "never seen"}
                </td>
                <td className="px-4 py-2">
                  <Pill tone={c.overdue ? "danger" : "brand"}>
                    {c.overdue ? "Overdue" : "On time"}
                  </Pill>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Runtime errors */}
      <SectionHeading
        title="Recent server errors"
        note={`${data.tiles.errors24h} in the last 24 hours. A burst of errors on one address can be someone feeding the site malformed input.`}
      />
      {data.runtimeErrors.length === 0 ? (
        <Empty>No server errors recorded.</Empty>
      ) : (
        <ul className="overflow-hidden rounded-[var(--radius-md)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)]">
          {data.runtimeErrors.map((e) => (
            <li
              key={e.id}
              className="border-t border-[color:var(--color-hairline)] px-4 py-3 first:border-t-0"
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                <Bug className="size-3.5 text-[color:var(--color-ink-soft)]" aria-hidden="true" />
                <span className="font-mono text-[color:var(--color-ink-soft)]">
                  {stamp(new Date(e.at))}
                </span>
                <span className="font-mono">
                  {e.method} {e.path}
                </span>
                {e.digest && (
                  <span className="font-mono text-[color:var(--color-ink-soft)]">
                    digest {e.digest}
                  </span>
                )}
              </div>
              <p className="mt-1 break-words text-sm">{e.message.slice(0, 300)}</p>
            </li>
          ))}
        </ul>
      )}
    </DashboardMasthead>
  );
}

function stamp(d: Date): string {
  return new Date(d).toISOString().replace("T", " ").slice(0, 16);
}

/** A short, human reading of a user-agent string. */
function device(ua: string | null): string {
  if (!ua) return "not recorded";
  const os = /Windows/.test(ua)
    ? "Windows"
    : /Android/.test(ua)
      ? "Android"
      : /iPhone|iPad/.test(ua)
        ? "iPhone or iPad"
        : /Mac OS X/.test(ua)
          ? "Mac"
          : /Linux/.test(ua)
            ? "Linux"
            : null;
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Chrome\//.test(ua)
      ? "Chrome"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Safari\//.test(ua)
          ? "Safari"
          : null;
  if (os && browser) return `${browser} on ${os}`;
  return ua.slice(0, 80);
}

function SectionHeading({ title, note }: { title: string; note?: string }) {
  return (
    <div className="mb-3 mt-10 border-t-2 border-[color:var(--color-ink)] pt-4">
      <h2 className="font-display text-xl">{title}</h2>
      {note && (
        <p className="mt-1 max-w-3xl text-sm text-[color:var(--color-ink-soft)]">
          {note}
        </p>
      )}
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-4 rounded-[var(--radius-md)] border border-dashed border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] p-6 text-sm text-[color:var(--color-ink-soft)]">
      {children}
    </p>
  );
}

function Tile({
  label,
  value,
  hint,
  icon,
  tone,
}: {
  label: string;
  value: number;
  hint: string;
  icon: React.ReactNode;
  tone?: "accent" | "danger";
}) {
  const toneCls =
    tone === "danger"
      ? "border-[color:var(--color-danger)] bg-[color:var(--color-danger)]/5"
      : tone === "accent"
        ? "border-[color:var(--color-accent)] bg-[color:var(--color-accent)]/5"
        : "border-[color:var(--color-hairline)] bg-[color:var(--color-surface)]";
  return (
    <div className={`rounded-[var(--radius-md)] border p-4 ${toneCls}`}>
      <div className="flex items-center gap-1.5 text-[0.65rem] uppercase tracking-[0.22em] text-[color:var(--color-ink-soft)]">
        {icon}
        {label}
      </div>
      <div className="mt-1 font-display tabular text-2xl">{value}</div>
      <p className="mt-0.5 text-[0.65rem] text-[color:var(--color-ink-soft)]">{hint}</p>
    </div>
  );
}

function Pill({
  tone,
  children,
}: {
  tone: "brand" | "accent" | "danger" | "muted";
  children: React.ReactNode;
}) {
  const cls =
    tone === "brand"
      ? "border-[color:var(--color-brand)] text-[color:var(--color-brand-strong)]"
      : tone === "accent"
        ? "border-[color:var(--color-accent)] text-[color:var(--color-ink)]"
        : tone === "danger"
          ? "border-[color:var(--color-danger)] text-[color:var(--color-danger)]"
          : "border-[color:var(--color-hairline)] text-[color:var(--color-ink-soft)]";
  return (
    <span
      className={`inline-flex items-center rounded-[var(--radius-pill)] border px-2 py-0.5 text-[0.6rem] uppercase tracking-[0.16em] ${cls}`}
    >
      {children}
    </span>
  );
}

function PostureRow({ check }: { check: PostureCheck }) {
  const Icon =
    check.status === "ok"
      ? CheckCircle2
      : check.status === "warn"
        ? TriangleAlert
        : XCircle;
  const iconCls =
    check.status === "ok"
      ? "text-[color:var(--color-brand-strong)]"
      : check.status === "warn"
        ? "text-[color:var(--color-accent)]"
        : "text-[color:var(--color-danger)]";
  return (
    <li className="flex gap-3 border-t border-[color:var(--color-hairline)] px-4 py-3 first:border-t-0">
      <Icon className={`mt-0.5 size-5 shrink-0 ${iconCls}`} aria-hidden="true" />
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">{check.label}</span>
          <Pill
            tone={
              check.status === "ok"
                ? "brand"
                : check.status === "warn"
                  ? "accent"
                  : "danger"
            }
          >
            {check.status === "ok"
              ? "OK"
              : check.status === "warn"
                ? "Look at this"
                : "Fix now"}
          </Pill>
        </div>
        <p className="mt-0.5 break-words text-xs text-[color:var(--color-ink-soft)]">
          {check.detail}
        </p>
      </div>
    </li>
  );
}

function EventRow({ event }: { event: SecurityEventRow }) {
  const tone =
    event.severity === "high"
      ? "danger"
      : event.severity === "medium"
        ? "accent"
        : event.severity === "info"
          ? "brand"
          : "muted";
  const code = typeof event.meta?.code === "string" ? event.meta.code : null;
  return (
    <tr className="border-t border-[color:var(--color-hairline)] align-top">
      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-[color:var(--color-ink-soft)]">
        {stamp(event.lastAt)}
      </td>
      <td className="px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <span>{event.label}</span>
          <Pill tone={tone}>{event.severity}</Pill>
        </div>
        {event.path && (
          <div className="mt-0.5 break-all font-mono text-[0.7rem] text-[color:var(--color-ink-soft)]">
            {event.path}
          </div>
        )}
      </td>
      <td className="tabular px-4 py-3">{event.count}</td>
      <td className="px-4 py-3 font-mono text-xs">{event.ip ?? "unknown"}</td>
      <td className="px-4 py-3 text-xs text-[color:var(--color-ink-soft)]">
        {event.actorEmail && <div>Account: {event.actorEmail}</div>}
        {code && <div>Reason: {code}</div>}
        <div>{device(event.userAgent)}</div>
        {event.count > 1 && <div>First seen {stamp(event.firstAt)}</div>}
      </td>
    </tr>
  );
}
