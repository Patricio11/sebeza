/**
 * Shortlist links: the read side and the link holder's answer
 * (2026-12-13, migration 0090, flag `feature_flag_shortlist_share`).
 *
 * A recruiter or employer shares a short list of candidates on one
 * vacancy with somebody outside Sebenza: the client company, a hiring
 * manager. The page behind the link shows:
 *
 *   - the role (title, profession, place, level, skills). Never the
 *     salary band, never the description, never the pipeline;
 *   - each listed person's PUBLIC profile, read through the same
 *     `dataProvider.getProfile` that serves /p/<handle>. Nothing here
 *     can out-reach what anyone may already open: no contact detail, no
 *     document, no ID.
 *
 * Every read re-checks, per person: still a yes on this vacancy, profile
 * still readable, has not blocked the sending organisation. Someone who
 * changes their mind simply stops appearing.
 *
 * No-enumeration rule (same as Self Apply): flag off, unknown token,
 * revoked, expired, closed vacancy and unverified organisation all come
 * back as one `null`.
 *
 * Plain module, NOT "use server": only server components and actions
 * that import it can call it.
 */

import "server-only";
import { randomBytes } from "node:crypto";
import { and, asc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { getSetting } from "@/lib/admin/settings";
import { dataProvider } from "@/lib/data/provider";
import { formatVacancyLocation } from "@/lib/employer/vacancies-display";
import { skillRequirements } from "@/lib/vacancy/skill-requirements";
import type { PublicProfile, WorkAvailabilityKind } from "@/lib/mock/types";

/** Most people on one link. A shortlist, not a database export. */
export const SHARE_MAX_CANDIDATES = 12;
/** Most live links on one vacancy. */
export const SHARE_MAX_ACTIVE_PER_VACANCY = 10;
/** How long a link may live, in days. */
export const SHARE_EXPIRY_DAYS = [7, 14, 30] as const;
export type ShareExpiryDays = (typeof SHARE_EXPIRY_DAYS)[number];

/** Invitation states that mean "this person said yes to this role". */
export const SHAREABLE_STATES = ["accepted", "accepted_with_notice"] as const;

export const SHARE_RESPONSES = ["interested", "not_now"] as const;
export type ShareResponse = (typeof SHARE_RESPONSES)[number];

export function isShareResponse(v: unknown): v is ShareResponse {
  return v === "interested" || v === "not_now";
}

/** Unguessable link token: 24 random bytes, about 32 URL-safe chars. */
export function mintShareToken(): string {
  return randomBytes(24).toString("base64url");
}

const TOKEN_RE = /^[A-Za-z0-9_-]{20,64}$/;

/** A link is live while it is neither revoked nor past its date. */
export function shareIsLive(
  share: { revokedAt: Date | null; expiresAt: Date },
  now: Date = new Date(),
): boolean {
  return share.revokedAt === null && share.expiresAt.getTime() > now.getTime();
}

export interface SharedCandidate {
  invitationId: string;
  profile: PublicProfile;
  /** The sender's line about this person. */
  senderNote: string | null;
  response: ShareResponse | null;
}

export interface SharedShortlist {
  orgName: string;
  /** organizations.verification as-is; the honest badge. */
  orgVerification: string;
  vacancyTitle: string;
  professionLabel: string;
  locationLabel: string;
  seniority: string | null;
  /** One entry per requirement, as labels ("any one of" groups hold
   *  more than one). */
  skillRequirements: string[][];
  note: string | null;
  expiresAt: string;
  candidates: SharedCandidate[];
}

interface LiveShare {
  id: string;
  vacancyId: string;
  organizationId: string;
  createdByUserId: string;
  note: string | null;
  expiresAt: Date;
  vacancyTitle: string;
  professionSlug: string;
  provinceSlug: string | null;
  citySlug: string | null;
  seniority: string | null;
  skillSlugs: string[];
  skillAnyOf: unknown;
  workAvailability: WorkAvailabilityKind[];
  orgName: string;
  orgVerification: string;
}

/** Resolve a token to a share that passes EVERY gate, or null. */
async function loadLiveShare(token: string): Promise<LiveShare | null> {
  if (!TOKEN_RE.test(token)) return null;
  if (!(await getSetting<boolean>("feature_flag_shortlist_share"))) return null;

  const rows = await getDb()
    .select({
      id: schema.vacancyShares.id,
      vacancyId: schema.vacancyShares.vacancyId,
      organizationId: schema.vacancyShares.organizationId,
      createdByUserId: schema.vacancyShares.createdByUserId,
      note: schema.vacancyShares.note,
      expiresAt: schema.vacancyShares.expiresAt,
      revokedAt: schema.vacancyShares.revokedAt,
      vacancyTitle: schema.vacancies.title,
      vacancyStatus: schema.vacancies.status,
      professionSlug: schema.vacancies.professionSlug,
      provinceSlug: schema.vacancies.provinceSlug,
      citySlug: schema.vacancies.citySlug,
      seniority: schema.vacancies.seniority,
      skillSlugs: schema.vacancies.skillSlugs,
      skillAnyOf: schema.vacancies.skillAnyOf,
      workAvailability: schema.vacancies.workAvailability,
      orgName: schema.organizations.name,
      orgVerification: schema.organizations.verification,
    })
    .from(schema.vacancyShares)
    .innerJoin(
      schema.vacancies,
      eq(schema.vacancies.id, schema.vacancyShares.vacancyId),
    )
    .innerJoin(
      schema.organizations,
      eq(schema.organizations.id, schema.vacancyShares.organizationId),
    )
    .where(eq(schema.vacancyShares.token, token))
    .limit(1);

  const r = rows[0];
  if (!r) return null;
  if (!shareIsLive(r)) return null;
  if (r.vacancyStatus !== "open") return null;
  if (r.orgVerification !== "verified") return null;
  return {
    id: r.id,
    vacancyId: r.vacancyId,
    organizationId: r.organizationId,
    createdByUserId: r.createdByUserId,
    note: r.note,
    expiresAt: r.expiresAt,
    vacancyTitle: r.vacancyTitle,
    professionSlug: r.professionSlug,
    provinceSlug: r.provinceSlug,
    citySlug: r.citySlug,
    seniority: r.seniority,
    skillSlugs: r.skillSlugs ?? [],
    skillAnyOf: r.skillAnyOf,
    workAvailability: (r.workAvailability ?? []) as WorkAvailabilityKind[],
    orgName: r.orgName,
    orgVerification: r.orgVerification,
  };
}

interface EligibleRow {
  invitationId: string;
  handle: string;
  senderNote: string | null;
  response: string | null;
}

/**
 * The listed people who may still be shown: a yes on THIS vacancy, a
 * profile that is not deleted, and no block against the sender.
 */
async function eligibleRows(share: LiveShare): Promise<EligibleRow[]> {
  const db = getDb();
  const rows = await db
    .select({
      invitationId: schema.vacancyShareCandidates.invitationId,
      profileId: schema.profiles.id,
      handle: schema.profiles.handle,
      deletedAt: schema.profiles.deletedAt,
      senderNote: schema.vacancyShareCandidates.senderNote,
      response: schema.vacancyShareCandidates.clientResponse,
    })
    .from(schema.vacancyShareCandidates)
    .innerJoin(
      schema.vacancyInvitations,
      eq(
        schema.vacancyInvitations.id,
        schema.vacancyShareCandidates.invitationId,
      ),
    )
    .innerJoin(
      schema.profiles,
      eq(schema.profiles.id, schema.vacancyInvitations.profileId),
    )
    .where(
      and(
        eq(schema.vacancyShareCandidates.shareId, share.id),
        eq(schema.vacancyInvitations.vacancyId, share.vacancyId),
        inArray(schema.vacancyInvitations.state, [...SHAREABLE_STATES]),
      ),
    )
    .orderBy(asc(schema.vacancyShareCandidates.position));

  const live = rows.filter((r) => r.deletedAt === null);
  if (live.length === 0) return [];

  const blocked = await db
    .select({ profileId: schema.seekerBlockedEmployers.profileId })
    .from(schema.seekerBlockedEmployers)
    .where(
      and(
        eq(schema.seekerBlockedEmployers.orgId, share.organizationId),
        inArray(
          schema.seekerBlockedEmployers.profileId,
          live.map((r) => r.profileId),
        ),
      ),
    );
  const blockedIds = new Set(blocked.map((b) => b.profileId));
  return live
    .filter((r) => !blockedIds.has(r.profileId))
    .map((r) => ({
      invitationId: r.invitationId,
      handle: r.handle,
      senderNote: r.senderNote,
      response: r.response,
    }));
}

/** The public read behind /shortlist/<token>. Null = not available. */
export async function getSharedShortlist(
  token: string,
): Promise<SharedShortlist | null> {
  const share = await loadLiveShare(token);
  if (!share) return null;
  const db = getDb();

  const [rows, professionRow, skillRows] = await Promise.all([
    eligibleRows(share),
    db
      .select({ label: schema.professions.label })
      .from(schema.professions)
      .where(eq(schema.professions.slug, share.professionSlug))
      .limit(1),
    share.skillSlugs.length > 0
      ? db
          .select({ slug: schema.skills.slug, label: schema.skills.label })
          .from(schema.skills)
          .where(inArray(schema.skills.slug, share.skillSlugs))
      : Promise.resolve([] as { slug: string; label: string }[]),
  ]);
  const skillLabel = new Map(skillRows.map((s) => [s.slug, s.label]));

  // The public profile read is the redaction boundary. A profile it
  // will not serve (suspended, visibility withdrawn) is left out.
  const candidates: SharedCandidate[] = [];
  for (const row of rows) {
    const profile = await dataProvider.getProfile(row.handle);
    if (!profile) continue;
    candidates.push({
      invitationId: row.invitationId,
      profile,
      senderNote: row.senderNote,
      response: isShareResponse(row.response) ? row.response : null,
    });
  }

  return {
    orgName: share.orgName,
    orgVerification: share.orgVerification,
    vacancyTitle: share.vacancyTitle,
    professionLabel: professionRow[0]?.label ?? share.professionSlug,
    locationLabel: formatVacancyLocation({
      provinceSlug: share.provinceSlug,
      citySlug: share.citySlug,
      workAvailability: share.workAvailability,
    }),
    seniority: share.seniority,
    skillRequirements: skillRequirements(
      share.skillSlugs,
      share.skillAnyOf,
    ).map((requirement) =>
      requirement.map((slug) => skillLabel.get(slug) ?? slug),
    ),
    note: share.note,
    expiresAt: share.expiresAt.toISOString(),
    candidates,
  };
}

export type RecordResponseResult =
  | {
      ok: true;
      changed: boolean;
      shareId: string;
      vacancyId: string;
      organizationId: string;
      vacancyTitle: string;
    }
  | { ok: false };

/**
 * Store the link holder's answer for one listed person. The token is
 * the proof; the person must still be eligible on that link. Returns
 * `changed: false` when the answer was already that value, so the
 * caller does not notify twice.
 */
export async function recordShareResponse(
  token: string,
  invitationId: string,
  response: ShareResponse,
): Promise<RecordResponseResult> {
  const share = await loadLiveShare(token);
  if (!share) return { ok: false };
  const row = (await eligibleRows(share)).find(
    (r) => r.invitationId === invitationId,
  );
  if (!row) return { ok: false };
  const base = {
    ok: true as const,
    shareId: share.id,
    vacancyId: share.vacancyId,
    organizationId: share.organizationId,
    vacancyTitle: share.vacancyTitle,
  };
  if (row.response === response) return { ...base, changed: false };
  await getDb()
    .update(schema.vacancyShareCandidates)
    .set({ clientResponse: response, clientRespondedAt: new Date() })
    .where(
      and(
        eq(schema.vacancyShareCandidates.shareId, share.id),
        eq(schema.vacancyShareCandidates.invitationId, invitationId),
      ),
    );
  return { ...base, changed: true };
}

/**
 * When an invitation was put on a shortlist link, for the SEEKER'S own
 * invitation page. The caller must already have established that the
 * invitation belongs to the signed-in seeker (getMyInvitation does).
 * Returns dates only: never the link, the recipient or the notes.
 */
export async function shareDatesForInvitation(
  invitationId: string,
): Promise<{ sharedAt: string; live: boolean }[]> {
  const rows = await getDb()
    .select({
      createdAt: schema.vacancyShares.createdAt,
      expiresAt: schema.vacancyShares.expiresAt,
      revokedAt: schema.vacancyShares.revokedAt,
    })
    .from(schema.vacancyShareCandidates)
    .innerJoin(
      schema.vacancyShares,
      eq(schema.vacancyShares.id, schema.vacancyShareCandidates.shareId),
    )
    .where(eq(schema.vacancyShareCandidates.invitationId, invitationId))
    .orderBy(asc(schema.vacancyShares.createdAt));
  const now = new Date();
  return rows.map((r) => ({
    sharedAt: r.createdAt.toISOString(),
    live: shareIsLive(r, now),
  }));
}
