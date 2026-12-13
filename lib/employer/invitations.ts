"use server";

/**
 * Phase 9.8.4  Vacancy invitations (bulk-invite + withdraw + reads).
 *
 * Same privacy invariant as `lib/employer/vacancies.ts`: every read is
 * scoped by `organizationId` (resolved via the parent vacancy) and
 * every write Server Action calls `verifyOrgVerified()` (Phase 32.3.1
 *, invitations require a VERIFIED org, matching the sibling
 * seeker-invite path) then re-checks vacancy ownership via
 * `getMyVacancy()` before mutating. The compliance assertion (a) in
 * 9.8.8 catches regressions.
 *
 * Consent gate (D5 + 9.8.8 check (b)): a row is only ever written
 * when the seeker had `vacancy_matching` consent in `state='granted'`
 * at write time. `bulkInviteToVacancy` splits selections into
 * eligible + skipped via `hasVacancyMatchingConsent()`; the
 * per-seeker skip reason lives in the audit log only and is NEVER
 * exposed in the response payload (it would leak consent state to the
 * employer). The action returns the soft summary numbers only.
 *
 * Role gating: Owner + Recruiter can invite + withdraw. Viewer is
 * read-only. Enforced via the existing `canEditVacancies()` helper.
 */

import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import { z } from "zod";

import { logAccess } from "@/lib/audit";
import { hasVacancyMatchingConsent } from "@/lib/consent/check";
import { createNotification, notifyOrgMembers } from "@/lib/notifications/server";

import { getMyVacancy, getMyOrgRole } from "./vacancies";
import { canEditVacancies } from "./vacancies-types";
import { verifyOrgVerified } from "@/lib/auth/dal";
import { enforce } from "@/lib/rate-limit";

// ─────────────────────────────────────────────────────────────────────────────
// Result shapes (kept narrow + serialisable for the client island)
// ─────────────────────────────────────────────────────────────────────────────

export type InvitationState =
  | "invited"
  | "accepted"
  | "accepted_with_notice"
  | "declined"
  | "reconsidering"
  | "withdrawn"
  | "expired"
  | "offer_made";

export type ActionResult<T extends object = object> =
  | ({ ok: true } & T)
  | { ok: false; message: string };

function ok<T extends object>(extra?: T): { ok: true } & T {
  return { ok: true, ...(extra ?? ({} as T)) };
}
function fail(message: string): { ok: false; message: string } {
  return { ok: false, message };
}

const SEASONAL_MONTH_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/**
 * Phase 9.21 D6  render a vacancy's season window as a one-line
 * suffix for the invitation notification body. Returns "" when the
 * window is unset so the body concatenation stays clean. Handles
 * D4's year-wrap (start > end is e.g. NovFeb) and the single-month
 * case (start === end is "December only").
 *
 * Lives in this file (not on the vacancy reader) because the
 * notification copy is its own concern  the vacancy detail page has
 * its own renderer with slightly different framing.
 */
function formatSeasonalWindowLine(
  window: import("@/lib/mock/types").SeasonalWindow | null,
): string {
  if (!window) return "";
  const startMonth = SEASONAL_MONTH_LABELS[window.startMonth - 1] ?? "?";
  const endMonth = SEASONAL_MONTH_LABELS[window.endMonth - 1] ?? "?";
  // Year follow-up  if the employer set anchor years, surface them so
  // the seeker reads "Nov 2026  Feb 2027" rather than the ambiguous
  // month-only "Nov  Feb". Year-less rows keep their original copy.
  const start = window.startYear
    ? `${startMonth} ${window.startYear}`
    : startMonth;
  const end = window.endYear ? `${endMonth} ${window.endYear}` : endMonth;
  const sameMonthAndYear =
    window.startMonth === window.endMonth &&
    (window.startYear ?? null) === (window.endYear ?? null);
  const range = sameMonthAndYear ? start : `${start}${end}`;
  const tail = window.recurringAnnually
    ? "annually"
    : "this year only, no recurrence";
  return `\n\nSeasonal window: ${range}, ${tail}.`;
}

/** Skip reason recorded in the audit log per D5. NEVER exposed to the
 *  employer UI  the action's response carries only counts. */
export type SkipReason =
  | "consent_not_granted"
  | "already_invited"
  | "profile_deleted"
  | "profile_not_found"
  // Phase 11.3.1  seeker's searchability is paused. Silent skip; the
  // employer sees only the soft "N not eligible right now" summary.
  | "searchability_paused"
  // Phase 11.3.2  seeker has blocked this org. Silent skip per D2.
  | "blocked_by_seeker";

/** Detail row for the employer's per-vacancy invitations panel. The
 *  `displayName` + `handle` come from the profile join; nothing here is
 *  PII the employer wouldn't already see in /search or the dossier. */
export interface InvitationRow {
  id: string;
  profileId: string;
  handle: string;
  displayName: string;
  state: InvitationState;
  /** Phase 34  provenance: employer-invited vs self-applied via the
   *  public link. Drives the "Self-applied" chip + the accept-rate
   *  strip's exclusion (a self-apply would fake a 100% acceptance). */
  origin: "employer_invite" | "self_apply";
  invitedAt: string;
  expiresAt: string | null;
  respondedAt: string | null;
  noticePeriodMonths: number | null;
  declineReason: string | null;
  declineNote: string | null;
  /** The counter-offer, when one was made. offerMadeAt doubles as the
   *  one-offer-ever marker: null means the button may still render. */
  offerNote: string | null;
  offerMadeAt: string | null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Reads
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Set of profile IDs already invited on this vacancy (any state).
 * The bulk-invite action uses this to short-circuit re-invites; the
 * match page uses it to flag already-invited rows so the employer
 * doesn't waste a slot on someone already in the pipeline.
 */
export async function getInvitedProfileIdsForVacancy(
  vacancyId: string,
): Promise<Set<string>> {
  const vacancy = await getMyVacancy(vacancyId);
  if (!vacancy) return new Set();
  const db = getDb();
  const rows = await db
    .select({ profileId: schema.vacancyInvitations.profileId })
    .from(schema.vacancyInvitations)
    .where(eq(schema.vacancyInvitations.vacancyId, vacancyId));
  return new Set(rows.map((r) => r.profileId));
}

/**
 * List every invitation on this vacancy, newest first. Joins to
 * `profiles` for the display fields the employer needs in the
 * pipeline panel. Org-scoped via `getMyVacancy` so a foreign org
 * cannot probe.
 */
export async function listInvitationsForVacancy(
  vacancyId: string,
): Promise<InvitationRow[]> {
  const vacancy = await getMyVacancy(vacancyId);
  if (!vacancy) return [];
  const db = getDb();
  const rows = await db
    .select({
      id: schema.vacancyInvitations.id,
      profileId: schema.vacancyInvitations.profileId,
      handle: schema.profiles.handle,
      displayName: schema.profiles.displayName,
      state: schema.vacancyInvitations.state,
      origin: schema.vacancyInvitations.origin,
      invitedAt: schema.vacancyInvitations.invitedAt,
      expiresAt: schema.vacancyInvitations.expiresAt,
      respondedAt: schema.vacancyInvitations.respondedAt,
      noticePeriodMonths: schema.vacancyInvitations.noticePeriodMonths,
      declineReason: schema.vacancyInvitations.declineReason,
      offerNote: schema.vacancyInvitations.offerNote,
      offerMadeAt: schema.vacancyInvitations.offerMadeAt,
      declineNote: schema.vacancyInvitations.declineNote,
    })
    .from(schema.vacancyInvitations)
    .innerJoin(
      schema.profiles,
      eq(schema.profiles.id, schema.vacancyInvitations.profileId),
    )
    .where(eq(schema.vacancyInvitations.vacancyId, vacancyId))
    .orderBy(desc(schema.vacancyInvitations.invitedAt));

  return rows.map((r) => ({
    id: r.id,
    profileId: r.profileId,
    handle: r.handle,
    displayName: r.displayName,
    state: r.state as InvitationState,
    origin: r.origin,
    invitedAt: toIso(r.invitedAt),
    expiresAt: r.expiresAt ? toIso(r.expiresAt) : null,
    respondedAt: r.respondedAt ? toIso(r.respondedAt) : null,
    noticePeriodMonths: r.noticePeriodMonths,
    declineReason: r.declineReason,
    offerNote: r.offerNote,
    offerMadeAt: r.offerMadeAt ? r.offerMadeAt.toISOString() : null,
    declineNote: r.declineNote,
  }));
}

// ─────────────────────────────────────────────────────────────────────────────
// Writes  Server Actions
// ─────────────────────────────────────────────────────────────────────────────

const bulkInviteSchema = z.object({
  vacancyId: z.string().min(1),
  // Cap at 50 per call to match the SEARCH_LIMIT on the match view.
  profileIds: z.array(z.string().min(1)).min(1).max(50),
  /**
   * Phase 9.19 Tier 3  optional employer-authored note attached to
   * every invite in this batch. Same 200-char cap as the Phase 9.17
   * seeker-invite note, same PII-flagged audit treatment (D6). NULL
   * / empty = no note. We deliberately do NOT persist the note on
   * the invitation row  it's a moment-of-invitation gesture, not a
   * durable field. Lives in the audit `meta.note` only, where the
   * Phase 9.17 PII flag already handles export sweeps.
   */
  personalNote: z
    .string()
    .trim()
    .max(200, "Note must be 200 characters or fewer.")
    .optional(),
});

/**
 * Bulk-invite a set of profiles to a vacancy.
 *
 * Splits the selection into:
 *   - **eligible**: consent granted + not already invited  writes an
 *     invitation row, fires `vacancy.invite` notification, audits as
 *     `vacancy.invite`.
 *   - **skipped**: anything that fails one of the gates. Each skip
 *     writes one `vacancy.invite.skip` audit row with the actual
 *     reason. The returned payload carries **counts only**  the
 *     per-seeker reason is never exposed (D5).
 *
 * The whole thing runs sequentially per seeker (no transaction across
 * the whole batch) because each consent-check + insert is independent;
 * a single bad seeker should not torpedo the batch.
 */
export async function bulkInviteToVacancy(
  input: z.infer<typeof bulkInviteSchema>,
): Promise<
  ActionResult<{
    invited: number;
    skipped: number;
  }>
> {
  const guard = await requireEditRole();
  if (!guard.ok) return guard;

  const parsed = bulkInviteSchema.safeParse(input);
  if (!parsed.success) return fail("Invalid invite request.");
  const { vacancyId, profileIds, personalNote } = parsed.data;

  // Phase 32.2.4  cap invite BATCHES per org. The 50-profile ceiling on
  // a single call was never a real limit because nothing capped the
  // number of calls. Every entry point funnels through here (the match
  // page, the /search selection funnel via bulkInviteByHandles, the
  // per-row single invite), so this is the one place it belongs.
  const inviteLimit = await enforce("invite", guard.orgId);
  if (!inviteLimit.ok) {
    return fail(
      "You've sent a lot of invitations in the last hour. Please pause and continue shortly.",
    );
  }
  const noteForMeta = personalNote && personalNote.length > 0 ? personalNote : null;

  // Re-fetch the vacancy with org scoping (the privacy invariant).
  const vacancy = await getMyVacancy(vacancyId);
  if (!vacancy) return fail("Vacancy not found in your organisation.");
  if (vacancy.status !== "open" && vacancy.status !== "draft") {
    // Closed / filled vacancies should not be inviting people.
    return fail("This vacancy is not open for invites.");
  }

  const db = getDb();

  // Pull the user_id + handle for each profile in one round trip.
  const profileRows = await db
    .select({
      id: schema.profiles.id,
      userId: schema.profiles.userId,
      handle: schema.profiles.handle,
      displayName: schema.profiles.displayName,
      deletedAt: schema.profiles.deletedAt,
    })
    .from(schema.profiles)
    .where(inArray(schema.profiles.id, profileIds));

  // Pre-compute the org's display name + the vacancy attribution
  // string  every notification body needs them. Fall back to org id
  // if the org record is somehow gone (shouldn't happen post-Phase 2).
  const orgRow = await db
    .select({ name: schema.organizations.name })
    .from(schema.organizations)
    .where(eq(schema.organizations.id, guard.orgId))
    .limit(1);
  const orgName = orgRow[0]?.name ?? "An employer";

  // Pull existing invitations on this vacancy for the `already_invited`
  // dedupe (cheaper than per-seeker existence checks inside the loop).
  const existingInvited = await getInvitedProfileIdsForVacancy(vacancyId);

  const expiresAt =
    vacancy.inviteExpiryDays != null && vacancy.inviteExpiryDays > 0
      ? new Date(
          Date.now() + vacancy.inviteExpiryDays * 24 * 60 * 60 * 1000,
        )
      : null;

  // Phase 11.3.4  freeze the vacancy spec at send time. The seeker sees
  // what the employer actually published when they sent the invite; the
  // snapshot is immutable for the lifetime of the invitation row. We
  // keep the shape minimal  enough for the seeker to evaluate the
  // role, nothing more.
  const vacancySnapshot = {
    title: vacancy.title,
    description: vacancy.description,
    professionSlug: vacancy.professionSlug,
    provinceSlug: vacancy.provinceSlug,
    citySlug: vacancy.citySlug,
    seniority: vacancy.seniority,
    skillSlugs: vacancy.skillSlugs,
    skillAnyOf: vacancy.skillAnyOf,
    workAvailability: vacancy.workAvailability,
    minYearsExperience: vacancy.minYearsExperience,
    minNqfLevel: vacancy.minNqfLevel,
    salaryBand: vacancy.salaryBand,
    capturedAt: new Date().toISOString(),
  };

  let invitedCount = 0;
  let skippedCount = 0;

  for (const pid of profileIds) {
    const profile = profileRows.find((p) => p.id === pid);

    if (!profile) {
      await logSkip(guard.userId, vacancyId, pid, "profile_not_found");
      skippedCount++;
      continue;
    }
    if (profile.deletedAt) {
      await logSkip(guard.userId, vacancyId, pid, "profile_deleted");
      skippedCount++;
      continue;
    }
    if (existingInvited.has(pid)) {
      await logSkip(guard.userId, vacancyId, pid, "already_invited");
      skippedCount++;
      continue;
    }

    const hasConsent = await hasVacancyMatchingConsent(profile.userId);
    if (!hasConsent) {
      await logSkip(guard.userId, vacancyId, pid, "consent_not_granted");
      skippedCount++;
      continue;
    }

    // Phase 11.3.1  searchability pause. Treated as a silent skip per
    // the D1 invariant ("not interested right now"). Same UX as the
    // consent-not-granted path: per-seeker reason in audit only, never
    // surfaced to the employer.
    const paused = await db
      .select({ pausedUntil: schema.consents.pausedUntil })
      .from(schema.consents)
      .where(
        and(
          eq(schema.consents.userId, profile.userId),
          eq(schema.consents.purpose, "searchability"),
        ),
      )
      .limit(1);
    const pausedUntil = paused[0]?.pausedUntil;
    if (pausedUntil && pausedUntil.getTime() > Date.now()) {
      await logSkip(guard.userId, vacancyId, pid, "searchability_paused");
      skippedCount++;
      continue;
    }

    // Phase 11.3.2  seeker has blocked this org. Silent skip per D2;
    // the employer never sees a block-specific reason.
    const blocked = await db
      .select({ id: schema.seekerBlockedEmployers.id })
      .from(schema.seekerBlockedEmployers)
      .where(
        and(
          eq(schema.seekerBlockedEmployers.profileId, pid),
          eq(schema.seekerBlockedEmployers.orgId, guard.orgId),
        ),
      )
      .limit(1);
    if (blocked.length > 0) {
      await logSkip(guard.userId, vacancyId, pid, "blocked_by_seeker");
      skippedCount++;
      continue;
    }

    // Eligible  write the invitation row + fire notification + audit.
    const invitationId = `inv_${randomUUID()}`;
    try {
      await db.insert(schema.vacancyInvitations).values({
        id: invitationId,
        vacancyId,
        profileId: pid,
        invitedByUserId: guard.userId,
        expiresAt,
        state: "invited",
        vacancySnapshot,
      });

      // Attributed notification per the plan: name the employer + the
      // role. No anonymous invites. Phase 9.19 D6  the personal note,
      // when present, is appended to the notification body (so the
      // seeker actually reads it) AND captured in the audit meta as a
      // PII-flagged field for the export sweep.
      const noteSuffix = noteForMeta
        ? `\n\nNote from ${orgName}: ${noteForMeta}`
        : "";
      // Phase 9.21 D6  season window line riding on the same body.
      // Informational only (D5)  the seeker reads it to decide; we
      // don't filter on it at the match layer.
      const seasonalLine = formatSeasonalWindowLine(vacancy.seasonalWindow);
      await createNotification({
        userId: profile.userId,
        kind: "vacancy.invite",
        title: `${orgName} flagged you for: ${vacancy.title}`,
        body:
          `Open the invite to accept, decline, or decline with a reason. ` +
          (expiresAt
            ? `Responds-by: ${expiresAt.toISOString().slice(0, 10)}.`
            : `No expiry on this invite.`) +
          seasonalLine +
          noteSuffix,
        link: `/dashboard/invitations/${invitationId}`,
        meta: {
          invitationId,
          vacancyId,
          orgId: guard.orgId,
          orgName,
        },
      });

      await logAccess({
        kind: "vacancy.invite",
        actor: guard.userId,
        subject: invitationId,
        meta: {
          orgId: guard.orgId,
          vacancyId,
          profileId: pid,
          handle: profile.handle,
          // Phase 9.19 D6  reuse the existing PII flag pattern from
          // Phase 9.17 (seeker-invite notes). Stored in audit only; not
          // mirrored on the invitation row.
          ...(noteForMeta ? { note: noteForMeta, notePii: true } : {}),
        },
      });

      invitedCount++;
    } catch (e) {
      // Unique-index violation = a race against another concurrent
      // bulk-invite; treat as already_invited (the audit-log row
      // captures the actual cause).
      // eslint-disable-next-line no-console
      console.error(`[bulkInviteToVacancy] insert failed for ${pid}:`, e);
      await logSkip(guard.userId, vacancyId, pid, "already_invited");
      skippedCount++;
    }
  }

  revalidatePath(`/employer/vacancies/${vacancyId}`);
  revalidatePath(`/employer/vacancies/${vacancyId}/match`);
  return ok({ invited: invitedCount, skipped: skippedCount });
}

const bulkInviteByHandlesSchema = z.object({
  vacancyId: z.string().min(1),
  // Same 50-cap as bulkInviteSchema  the /search selection is capped
  // client-side at the same number.
  handles: z.array(z.string().min(1).max(80)).min(1).max(50),
  personalNote: z
    .string()
    .trim()
    .max(200, "Note must be 200 characters or fewer.")
    .optional(),
});

/**
 * Phase 29.3  bulk-invite by PUBLIC handle, for the /search selection
 * funnel. The public result row exposes `handle` only (Redaction Rule:
 * internal profile ids never appear in public payloads), so the
 * selection arrives as handles and gets resolved to profile ids HERE
 * inside the same verified-employer boundary as every other invite
 * write. Delegates to `bulkInviteToVacancy`, which stays the single
 * home for consent gates, dedupe, caps, notifications and audit.
 *
 * Handles that no longer resolve (profile deleted between selection
 * and send) are reported inside the returned `skipped` count  the
 * caller sees honest totals, never a silent shrink.
 */
export async function bulkInviteByHandles(
  input: z.infer<typeof bulkInviteByHandlesSchema>,
): Promise<ActionResult<{ invited: number; skipped: number }>> {
  const guard = await requireEditRole();
  if (!guard.ok) return guard;

  const parsed = bulkInviteByHandlesSchema.safeParse(input);
  if (!parsed.success) return fail("Invalid invite request.");
  const { vacancyId, handles, personalNote } = parsed.data;

  const db = getDb();
  const rows = await db
    .select({ id: schema.profiles.id, handle: schema.profiles.handle })
    .from(schema.profiles)
    .where(inArray(schema.profiles.handle, Array.from(new Set(handles))));
  const unresolved = handles.length - rows.length;

  if (rows.length === 0) {
    // Nothing resolvable  every selection entry is stale. Honest zero.
    return ok({ invited: 0, skipped: handles.length });
  }

  const res = await bulkInviteToVacancy({
    vacancyId,
    profileIds: rows.map((r) => r.id),
    ...(personalNote && personalNote.length > 0 ? { personalNote } : {}),
  });
  if (!res.ok) return res;
  return ok({
    invited: res.invited,
    skipped: res.skipped + Math.max(0, unresolved),
  });
}

const withdrawSchema = z.object({
  invitationId: z.string().min(1),
});

/**
 * Employer withdraws an active invitation. Only `state='invited'` can
 * be withdrawn  if the seeker has already responded, withdrawal is
 * not the right tool (cancel the vacancy or let the lifecycle play
 * out).
 */
export async function withdrawInvitation(
  input: z.infer<typeof withdrawSchema>,
): Promise<ActionResult> {
  const guard = await requireEditRole();
  if (!guard.ok) return guard;

  const parsed = withdrawSchema.safeParse(input);
  if (!parsed.success) return fail("Invalid invitation id.");
  const { invitationId } = parsed.data;

  const db = getDb();

  // Re-fetch + org-scope check via the parent vacancy.
  const rows = await db
    .select({
      id: schema.vacancyInvitations.id,
      vacancyId: schema.vacancyInvitations.vacancyId,
      profileId: schema.vacancyInvitations.profileId,
      state: schema.vacancyInvitations.state,
      organizationId: schema.vacancies.organizationId,
      orgName: schema.organizations.name,
      vacancyTitle: schema.vacancies.title,
      profileUserId: schema.profiles.userId,
      handle: schema.profiles.handle,
    })
    .from(schema.vacancyInvitations)
    .innerJoin(
      schema.vacancies,
      eq(schema.vacancies.id, schema.vacancyInvitations.vacancyId),
    )
    .innerJoin(
      schema.organizations,
      eq(schema.organizations.id, schema.vacancies.organizationId),
    )
    .innerJoin(
      schema.profiles,
      eq(schema.profiles.id, schema.vacancyInvitations.profileId),
    )
    .where(eq(schema.vacancyInvitations.id, invitationId))
    .limit(1);

  const row = rows[0];
  if (!row) return fail("Invitation not found.");
  if (row.organizationId !== guard.orgId) {
    // Don't disclose existence  same shape as `getMyVacancy`.
    return fail("Invitation not found.");
  }
  if (row.state !== "invited") {
    return fail(
      "This invite has already moved past the 'invited' state and can't be withdrawn.",
    );
  }

  await db
    .update(schema.vacancyInvitations)
    .set({ state: "withdrawn", respondedAt: new Date() })
    .where(eq(schema.vacancyInvitations.id, invitationId));

  await createNotification({
    userId: row.profileUserId,
    kind: "vacancy.invite.expired", // re-use the polite "no longer open" kind
    title: `${row.orgName} withdrew an invitation`,
    body: `The invite for "${row.vacancyTitle}" is no longer open. No action required.`,
    meta: {
      invitationId,
      vacancyId: row.vacancyId,
      reason: "withdrawn_by_employer",
    },
  });

  await logAccess({
    kind: "vacancy.invite.withdraw",
    actor: guard.userId,
    subject: invitationId,
    meta: {
      orgId: guard.orgId,
      vacancyId: row.vacancyId,
      profileId: row.profileId,
      handle: row.handle,
    },
  });

  revalidatePath(`/employer/vacancies/${row.vacancyId}`);
  return ok();
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Phase 32.3.1 (security remediation)  invitations require a VERIFIED
 * organisation, not merely an employer session.
 *
 * This used to call `verifyEmployer()` (permissive  it returns
 * unverified / pending / rejected orgs too), which made the Server
 * Action strictly WEAKER than its own UI: `/search` only renders the
 * invite affordance when `verification === "verified"`, so anyone
 * calling the action directly bypassed a gate the interface enforced.
 * An unvetted company could create a vacancy and then blast named
 * invitations at up to 50 seekers per batch under a company name
 * nobody had checked.
 *
 * `verifyOrgVerified()` is what the sibling seeker-invite path has
 * always used (`lib/employer/seeker-invitations.ts`)  this brings the
 * two into line. Vacancy CREATION deliberately stays permissive
 * (`vacancies.ts` keeps its own `requireEditRole`): drafting a role
 * before verification completes is reasonable onboarding, and nothing
 * reaches a seeker until an invite is sent.
 */
async function requireEditRole(): Promise<
  | { ok: true; orgId: string; userId: string }
  | { ok: false; message: string }
> {
  const session = await verifyOrgVerified();
  if (!session.orgId) {
    return { ok: false, message: "No organisation context." };
  }
  const role = await getMyOrgRole();
  if (!canEditVacancies(role)) {
    return {
      ok: false,
      message:
        "Your role is read-only for vacancies. Ask an Owner or Recruiter to invite candidates.",
    };
  }
  return { ok: true, orgId: session.orgId, userId: session.id };
}

async function logSkip(
  actor: string,
  vacancyId: string,
  profileId: string,
  reason: SkipReason,
): Promise<void> {
  await logAccess({
    kind: "vacancy.invite.skip",
    actor,
    subject: profileId,
    meta: { vacancyId, reason },
  });
}

function toIso(d: Date | string): string {
  return d instanceof Date ? d.toISOString() : new Date(d).toISOString();
}

// Cron-only helpers live in `./invitations-cron.ts`  a non-"use server"
// sibling so they can't accidentally become Server Actions invokable by
// a client component import. See PHASE_9_8_PLAN.md task 9.8.4 for the
// /api/cron/vacancy-invite-expiry contract.

// ─────────────────────────────────────────────────────────────────────────────
// The counter-offer (founder request, 2026-08-22)
// ─────────────────────────────────────────────────────────────────────────────

const offerSchema = z.object({
  invitationId: z.string().min(1),
  /** Required, unlike the invite note: an offer with no content is just
   *  a nudge, and nudging someone who said no is the thing this feature
   *  is designed not to be. Same 200-char cap + PII posture as notes. */
  note: z.string().trim().min(10, "Say what has changed, in at least a few words.").max(200),
});

/**
 * Answer a decline with ONE improved offer.
 *
 * The platform collects why the seeker declined and shows the employer
 * the reason; this is the action that closes that loop. Guards, in
 * order of intent:
 *
 *   - Owner/Recruiter only, org-scoped, vacancy still open or draft.
 *   - The invitation is currently `declined`.
 *   - No offer has ever been made on it (`offer_made_at IS NULL`),
 *     enforced again inside the conditional UPDATE so two tabs cannot
 *     race past the cap. One offer, ever. A second decline is final.
 *
 * The note is employer-authored content shown to the seeker. If the
 * employer chooses to reveal better pay in it, that is their deliberate
 * disclosure; the platform still never leaks the salary band itself.
 */
export async function makeOfferOnInvitation(
  input: z.infer<typeof offerSchema>,
): Promise<ActionResult> {
  const guard = await requireEditRole();
  if (!guard.ok) return guard;

  const parsed = offerSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid offer.");
  }
  const { invitationId, note } = parsed.data;

  const db = getDb();
  const rows = await db
    .select({
      id: schema.vacancyInvitations.id,
      vacancyId: schema.vacancyInvitations.vacancyId,
      state: schema.vacancyInvitations.state,
      offerMadeAt: schema.vacancyInvitations.offerMadeAt,
      organizationId: schema.vacancies.organizationId,
      vacancyStatus: schema.vacancies.status,
      orgName: schema.organizations.name,
      vacancyTitle: schema.vacancies.title,
      profileUserId: schema.profiles.userId,
    })
    .from(schema.vacancyInvitations)
    .innerJoin(
      schema.vacancies,
      eq(schema.vacancies.id, schema.vacancyInvitations.vacancyId),
    )
    .innerJoin(
      schema.organizations,
      eq(schema.organizations.id, schema.vacancies.organizationId),
    )
    .innerJoin(
      schema.profiles,
      eq(schema.profiles.id, schema.vacancyInvitations.profileId),
    )
    .where(eq(schema.vacancyInvitations.id, invitationId))
    .limit(1);

  const row = rows[0];
  if (!row) return fail("Invitation not found.");
  if (row.organizationId !== guard.orgId) return fail("Invitation not found.");
  if (row.vacancyStatus !== "open" && row.vacancyStatus !== "draft") {
    return fail(`The vacancy is ${row.vacancyStatus}; re-open it before making an offer.`);
  }
  if (row.state !== "declined") {
    return fail("An offer can only answer a decline.");
  }
  if (row.offerMadeAt) {
    return fail(
      "An offer was already made on this invitation. One offer per person: a second decline is final.",
    );
  }

  // Conditional update: the state AND the one-offer cap re-checked at
  // the database, so a concurrent second tab cannot double-offer.
  const updated = await db
    .update(schema.vacancyInvitations)
    .set({
      state: "offer_made",
      offerNote: note,
      offerMadeAt: new Date(),
      offerMadeByUserId: guard.userId,
    })
    .where(
      and(
        eq(schema.vacancyInvitations.id, invitationId),
        eq(schema.vacancyInvitations.state, "declined"),
        isNull(schema.vacancyInvitations.offerMadeAt),
      ),
    )
    .returning({ id: schema.vacancyInvitations.id });
  if (updated.length === 0) {
    return fail("The invitation changed in the meantime. Refresh and try again.");
  }

  await createNotification({
    userId: row.profileUserId,
    kind: "vacancy.offer",
    title: `${row.orgName} came back with an offer`,
    body: `You declined "${row.vacancyTitle}", and they answered with an improved offer. It is still your call: accept, or decline and that is final.`,
    link: `/dashboard/invitations/${invitationId}`,
    meta: { invitationId, vacancyId: row.vacancyId, notePii: true },
  });

  await logAccess({
    kind: "vacancy.offer",
    actor: guard.userId,
    subject: invitationId,
    meta: {
      orgId: guard.orgId,
      vacancyId: row.vacancyId,
      // The note is PII-adjacent employer content; flagged like invite
      // notes so export sweeps treat it accordingly.
      notePii: true,
    },
  });

  revalidatePath(`/employer/vacancies/${row.vacancyId}`);
  return ok();
}
