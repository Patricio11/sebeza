"use server";

/**
 * Shortlist links: the sender's side (2026-12-13, migration 0090,
 * flag `feature_flag_shortlist_share`).
 *
 * A verified organisation shares a short list of people who ACCEPTED
 * one of its vacancies with somebody outside Sebenza. Read side and the
 * rules of what the page may show: lib/vacancy/shares.ts.
 *
 * Every action here: verified organisation, an editing role (Viewers
 * are read-only), the vacancy belongs to the caller's organisation.
 * Each listed person gets a notice the moment the link is made.
 */

import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { getSetting } from "@/lib/admin/settings";
import { logAccess } from "@/lib/audit";
import { verifyOrgVerified } from "@/lib/auth/dal";
import { memberCanEdit, READ_ONLY_ROLE_MESSAGE } from "@/lib/employer/org-role";
import { getMyVacancy } from "@/lib/employer/vacancies";
import { createNotification } from "@/lib/notifications/server";
import { noteHasContactDetails } from "@/lib/profile/project-links";
import {
  SHAREABLE_STATES,
  SHARE_EXPIRY_DAYS,
  SHARE_MAX_ACTIVE_PER_VACANCY,
  SHARE_MAX_CANDIDATES,
  isShareResponse,
  mintShareToken,
  shareIsLive,
  type ShareResponse,
} from "@/lib/vacancy/shares";

export type ShareActionResult<T extends object = object> =
  | ({ ok: true } & T)
  | { ok: false; message: string };

const fail = (message: string) => ({ ok: false as const, message });

const CONTACT_MESSAGE =
  "Leave phone numbers and email addresses out of notes. Contact details are shared only through Sebenza, with the person's consent.";

export interface ShortlistShareCandidate {
  invitationId: string;
  displayName: string;
  handle: string;
  senderNote: string | null;
  response: ShareResponse | null;
  respondedAt: string | null;
  /** False when the person no longer counts as a yes on this vacancy;
   *  the public page has already stopped showing them. */
  stillListed: boolean;
}

export interface ShortlistShareRow {
  id: string;
  token: string;
  recipientLabel: string | null;
  note: string | null;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
  /** Past its date (decided on the server, so the page and the list
   *  never disagree about "now"). */
  expired: boolean;
  live: boolean;
  candidates: ShortlistShareCandidate[];
}

/** Every shortlist link on one of the caller's vacancies, newest first. */
export async function listShortlistShares(
  vacancyId: string,
): Promise<ShortlistShareRow[]> {
  const vacancy = await getMyVacancy(vacancyId);
  if (!vacancy) return [];
  const db = getDb();
  const shares = await db
    .select()
    .from(schema.vacancyShares)
    .where(
      and(
        eq(schema.vacancyShares.vacancyId, vacancy.id),
        eq(schema.vacancyShares.organizationId, vacancy.organizationId),
      ),
    )
    .orderBy(desc(schema.vacancyShares.createdAt));
  if (shares.length === 0) return [];

  const rows = await db
    .select({
      shareId: schema.vacancyShareCandidates.shareId,
      invitationId: schema.vacancyShareCandidates.invitationId,
      position: schema.vacancyShareCandidates.position,
      senderNote: schema.vacancyShareCandidates.senderNote,
      response: schema.vacancyShareCandidates.clientResponse,
      respondedAt: schema.vacancyShareCandidates.clientRespondedAt,
      state: schema.vacancyInvitations.state,
      displayName: schema.profiles.displayName,
      handle: schema.profiles.handle,
      deletedAt: schema.profiles.deletedAt,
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
      inArray(
        schema.vacancyShareCandidates.shareId,
        shares.map((s) => s.id),
      ),
    );

  const shareable = new Set<string>(SHAREABLE_STATES);
  const now = new Date();
  return shares.map((s) => ({
    id: s.id,
    token: s.token,
    recipientLabel: s.recipientLabel,
    note: s.note,
    createdAt: s.createdAt.toISOString(),
    expiresAt: s.expiresAt.toISOString(),
    revokedAt: s.revokedAt ? s.revokedAt.toISOString() : null,
    expired: s.expiresAt.getTime() <= now.getTime(),
    live: shareIsLive(s, now) && vacancy.status === "open",
    candidates: rows
      .filter((r) => r.shareId === s.id)
      .sort((a, b) => a.position - b.position)
      .map((r) => ({
        invitationId: r.invitationId,
        displayName: r.displayName,
        handle: r.handle,
        senderNote: r.senderNote,
        response: isShareResponse(r.response) ? r.response : null,
        respondedAt: r.respondedAt ? r.respondedAt.toISOString() : null,
        stillListed: shareable.has(r.state) && r.deletedAt === null,
      })),
  }));
}

const createSchema = z.object({
  vacancyId: z.string().min(1),
  candidates: z
    .array(
      z.object({
        invitationId: z.string().min(1),
        note: z.string().trim().max(200).optional(),
      }),
    )
    .min(1)
    .max(SHARE_MAX_CANDIDATES),
  recipientLabel: z.string().trim().max(80).optional(),
  note: z.string().trim().max(400).optional(),
  expiryDays: z.number().int(),
});

export async function createShortlistShare(
  input: z.infer<typeof createSchema>,
): Promise<ShareActionResult<{ shareId: string; token: string }>> {
  const session = await verifyOrgVerified();
  if (!(await memberCanEdit(session.id, session.orgId))) {
    return fail(READ_ONLY_ROLE_MESSAGE);
  }
  if (!(await getSetting<boolean>("feature_flag_shortlist_share"))) {
    return fail("Shortlist links are not switched on yet.");
  }

  const parsed = createSchema.safeParse(input);
  if (!parsed.success) {
    return fail(
      `Pick between one and ${SHARE_MAX_CANDIDATES} people, and keep notes short.`,
    );
  }
  const v = parsed.data;
  if (!(SHARE_EXPIRY_DAYS as readonly number[]).includes(v.expiryDays)) {
    return fail("Choose how long the link should work.");
  }
  const texts = [v.note, v.recipientLabel, ...v.candidates.map((c) => c.note)];
  if (texts.some((t) => t && noteHasContactDetails(t))) {
    return fail(CONTACT_MESSAGE);
  }

  const vacancy = await getMyVacancy(v.vacancyId);
  if (!vacancy) return fail("Vacancy not found in your organisation.");
  if (vacancy.status !== "open") {
    return fail("Open the vacancy first. A shortlist link works only while the vacancy is open.");
  }

  const db = getDb();
  const ids = Array.from(new Set(v.candidates.map((c) => c.invitationId)));
  // Only people who said yes to THIS vacancy can be put on a list.
  const eligible = await db
    .select({
      invitationId: schema.vacancyInvitations.id,
      profileUserId: schema.profiles.userId,
    })
    .from(schema.vacancyInvitations)
    .innerJoin(
      schema.profiles,
      eq(schema.profiles.id, schema.vacancyInvitations.profileId),
    )
    .where(
      and(
        eq(schema.vacancyInvitations.vacancyId, vacancy.id),
        inArray(schema.vacancyInvitations.id, ids),
        inArray(schema.vacancyInvitations.state, [...SHAREABLE_STATES]),
      ),
    );
  if (eligible.length !== ids.length) {
    return fail(
      "Someone on this list is no longer an accepted candidate. Refresh the page and pick again.",
    );
  }

  const existing = await db
    .select({
      revokedAt: schema.vacancyShares.revokedAt,
      expiresAt: schema.vacancyShares.expiresAt,
    })
    .from(schema.vacancyShares)
    .where(eq(schema.vacancyShares.vacancyId, vacancy.id));
  if (
    existing.filter((s) => shareIsLive(s)).length >=
    SHARE_MAX_ACTIVE_PER_VACANCY
  ) {
    return fail(
      "This vacancy already has the most live links it can hold. Switch one off first.",
    );
  }

  const shareId = `vsh_${randomUUID()}`;
  const token = mintShareToken();
  const expiresAt = new Date(Date.now() + v.expiryDays * 24 * 60 * 60 * 1000);
  const noteById = new Map(
    v.candidates.map((c) => [c.invitationId, c.note?.trim() || null]),
  );

  await db.transaction(async (tx) => {
    await tx.insert(schema.vacancyShares).values({
      id: shareId,
      vacancyId: vacancy.id,
      organizationId: session.orgId,
      createdByUserId: session.id,
      token,
      recipientLabel: v.recipientLabel?.trim() || null,
      note: v.note?.trim() || null,
      expiresAt,
    });
    await tx.insert(schema.vacancyShareCandidates).values(
      ids.map((invitationId, position) => ({
        shareId,
        invitationId,
        position,
        senderNote: noteById.get(invitationId) ?? null,
      })),
    );
  });

  await logAccess({
    kind: "vacancy.share.create",
    actor: session.id,
    subject: shareId,
    meta: {
      orgId: session.orgId,
      vacancyId: vacancy.id,
      invitationIds: ids,
      expiryDays: v.expiryDays,
      // Sender-written text about people; flagged like invite notes.
      notePii: true,
    },
  });

  // Transparency: each person is told, and told what the reader sees.
  for (const row of eligible) {
    await createNotification({
      userId: row.profileUserId,
      kind: "vacancy.share.sent",
      title: `${session.orgName} shared your profile for "${vacancy.title}"`,
      body: `You accepted this role, and ${session.orgName} has put you on a shortlist for the people making the hiring decision. They see your public profile only. Your phone number, email and documents stay private until you agree to share them.`,
      link: `/dashboard/invitations/${row.invitationId}`,
      meta: { invitationId: row.invitationId, vacancyId: vacancy.id, shareId },
      dedupeKey: shareId,
    });
  }

  revalidatePath(`/employer/vacancies/${vacancy.id}`);
  return { ok: true, shareId, token };
}

export async function revokeShortlistShare(input: {
  shareId: string;
}): Promise<ShareActionResult> {
  const session = await verifyOrgVerified();
  if (!(await memberCanEdit(session.id, session.orgId))) {
    return fail(READ_ONLY_ROLE_MESSAGE);
  }
  if (typeof input?.shareId !== "string" || input.shareId.length === 0) {
    return fail("Link not found.");
  }
  const db = getDb();
  const rows = await db
    .select({
      id: schema.vacancyShares.id,
      vacancyId: schema.vacancyShares.vacancyId,
      revokedAt: schema.vacancyShares.revokedAt,
    })
    .from(schema.vacancyShares)
    .where(
      and(
        eq(schema.vacancyShares.id, input.shareId),
        eq(schema.vacancyShares.organizationId, session.orgId),
      ),
    )
    .limit(1);
  const share = rows[0];
  if (!share) return fail("Link not found.");
  if (!share.revokedAt) {
    await db
      .update(schema.vacancyShares)
      .set({ revokedAt: new Date() })
      .where(eq(schema.vacancyShares.id, share.id));
    await logAccess({
      kind: "vacancy.share.revoke",
      actor: session.id,
      subject: share.id,
      meta: { orgId: session.orgId, vacancyId: share.vacancyId },
    });
  }
  revalidatePath(`/employer/vacancies/${share.vacancyId}`);
  return { ok: true };
}
