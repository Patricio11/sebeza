"use server";

/**
 * Phase 5  Employer reveal flows.
 *
 * Three locks gate every reveal (`docs/PHASE_5_PLAN.md` re-check #1):
 *   1. Employer's organisation is verified
 *   2. Seeker has granted the relevant consent
 *      - `contact_reveal` for the contact card
 *      - `document_sharing` for a qualification download
 *   3. Action audit-logs the event with `actor = userId`,
 *      `subject = profileId`, `meta = { orgId, ... }`
 *
 * Missing any of these → action returns `{ ok: false, message }` with a
 * clear reason. **No silent failures.**
 *
 * `revealContact` returns the contact card (currently just email + city;
 * phone is Phase 8 alongside SMS verification).
 *
 * `downloadQualification` mints a short-lived signed URL for the file in
 * Supabase Storage. The audit row captures the qualification id; meta
 * carries the title so it's grep-able in the admin ledger.
 */

import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { verifyOrgVerified } from "@/lib/auth/dal";
import { memberCanEdit, READ_ONLY_ROLE_MESSAGE } from "@/lib/employer/org-role";
import { logAccess } from "@/lib/audit";
import { enforce } from "@/lib/rate-limit";
import { signedDocumentUrl } from "@/lib/storage/signed";
import { createNotification } from "@/lib/notifications/server";

export type ActionResult<T extends object = object> =
  | ({ ok: true } & T)
  | { ok: false; message: string };

function ok<T extends object>(extra?: T): { ok: true } & T {
  return { ok: true, ...(extra ?? ({} as T)) };
}
function fail(message: string): { ok: false; message: string } {
  return { ok: false, message };
}

// ─────────────────────────────────────────────────────────────────────────────
// revealContact  emits the email + city after consent check
// ─────────────────────────────────────────────────────────────────────────────

export interface ContactReveal {
  email: string;
  city: string;
  /** Catalog version of the consent the seeker actually granted. */
  consentVersion: string;
  /** ISO timestamp  for the audit-log surface on the reveal card. */
  revealedAt: string;
}

export async function revealContact(input: {
  handle: string;
}): Promise<ActionResult<{ contact: ContactReveal }>> {
  if (!input?.handle) return fail("Missing profile handle.");
  const session = await verifyOrgVerified();
  // 2026-12-07 (security audit, C4): a reveal is an act in the
  // organisation's name (audited, and the seeker is told), so the
  // read-only Viewer role cannot perform it.
  if (!(await memberCanEdit(session.id, session.orgId))) {
    return fail(READ_ONLY_ROLE_MESSAGE);
  }

  // Phase 26.2 (security audit)  reveal is now rate-limited per org (the
  // "reveal" bucket, 20/hr). The verified-org gate + consent + audit still
  // carry the authorisation load; this stops a compromised or scraping org
  // account from bulk-enumerating seeker contact details.
  const limit = await enforce("reveal", session.orgId);
  if (!limit.ok) {
    return fail(
      "Reveal limit reached for this hour, please try again shortly.",
    );
  }

  const db = getDb();

  // Look up the target profile + owning user + active consent.
  const profileRows = await db
    .select({
      profileId: schema.profiles.id,
      userId: schema.profiles.userId,
      email: schema.appUser.email,
      city: schema.profiles.city,
    })
    .from(schema.profiles)
    .innerJoin(schema.appUser, eq(schema.appUser.id, schema.profiles.userId))
    .where(
      and(
        eq(schema.profiles.handle, input.handle),
        // 2026-12-07 (security audit): an erased or suspended account's
        // contact details must not be handed out. Erasure leaves the
        // consent row "granted" during the 30-day grace window, so
        // consent alone did not stop this.
        isNull(schema.profiles.deletedAt),
        isNull(schema.appUser.deletedAt),
        isNull(schema.appUser.suspendedAt),
      ),
    )
    .limit(1);

  const row = profileRows[0];
  if (!row) return fail("Profile not found.");

  // A seeker who blocked this organisation has said no to it. Same
  // answer as a missing profile, so the block itself is not disclosed.
  const blocked = await db
    .select({ id: schema.seekerBlockedEmployers.id })
    .from(schema.seekerBlockedEmployers)
    .where(
      and(
        eq(schema.seekerBlockedEmployers.profileId, row.profileId),
        eq(schema.seekerBlockedEmployers.orgId, session.orgId),
      ),
    )
    .limit(1);
  if (blocked[0]) return fail("Profile not found.");

  // Consent check  must be explicitly granted (not 'none' or 'revoked').
  const consentRows = await db
    .select({
      state: schema.consents.state,
      version: schema.consents.version,
    })
    .from(schema.consents)
    .where(
      and(
        eq(schema.consents.userId, row.userId),
        eq(schema.consents.purpose, "contact_reveal"),
      ),
    )
    .limit(1);

  const consent = consentRows[0];
  if (!consent || consent.state !== "granted") {
    return fail(
      "This seeker hasn't granted contact-reveal consent. We can't surface their details.",
    );
  }

  const now = new Date();

  await logAccess({
    kind: "profile.contact.reveal",
    actor: session.id,
    subject: row.profileId,
    meta: {
      orgId: session.orgId,
      handle: input.handle,
      consentVersion: consent.version,
    },
  });

  const orgNameRow = await db
    .select({ name: schema.organizations.name })
    .from(schema.organizations)
    .where(eq(schema.organizations.id, session.orgId))
    .limit(1);
  const orgName = orgNameRow[0]?.name ?? "An employer";

  await createNotification({
    userId: row.userId,
    kind: "contact.revealed",
    title: `${orgName} revealed your contact`,
    body: "Your email was shared under your active consent (POPIA-logged).",
    link: "/dashboard/activity",
    meta: {
      orgId: session.orgId,
      orgName,
      consentVersion: consent.version,
    },
  });

  revalidatePath(`/employer/dossier/${input.handle}`);

  return ok({
    contact: {
      email: row.email,
      city: row.city,
      consentVersion: consent.version,
      revealedAt: now.toISOString(),
    },
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// downloadQualification  mints a 60-second signed URL for the file
// ─────────────────────────────────────────────────────────────────────────────

export async function downloadQualification(input: {
  qualificationId: string;
}): Promise<ActionResult<{ url: string }>> {
  if (!input?.qualificationId) return fail("Missing qualification id.");
  const session = await verifyOrgVerified();
  if (!(await memberCanEdit(session.id, session.orgId))) {
    return fail(READ_ONLY_ROLE_MESSAGE);
  }
  // 2026-12-07 (security audit): same per-org budget as contact reveal.
  // Without it signed document links could be minted in bulk.
  const limit = await enforce("reveal", `doc:${session.orgId}`);
  if (!limit.ok) {
    return fail("Download limit reached for this hour, please try again shortly.");
  }
  const db = getDb();

  // Join the qualification → its profile → owning user → document_sharing
  // consent, in one round-trip. Refuse if any link breaks.
  const rows = await db
    .select({
      qualificationId: schema.qualifications.id,
      title: schema.qualifications.title,
      docKey: schema.qualifications.documentStorageKey,
      profileId: schema.profiles.id,
      handle: schema.profiles.handle,
      userId: schema.profiles.userId,
    })
    .from(schema.qualifications)
    .innerJoin(schema.profiles, eq(schema.profiles.id, schema.qualifications.profileId))
    .where(eq(schema.qualifications.id, input.qualificationId))
    .limit(1);
  const row = rows[0];
  if (!row) return fail("Qualification not found.");
  if (!row.docKey) {
    return fail("No document on file for that qualification.");
  }

  const consentRows = await db
    .select({ state: schema.consents.state })
    .from(schema.consents)
    .where(
      and(
        eq(schema.consents.userId, row.userId),
        eq(schema.consents.purpose, "document_sharing"),
      ),
    )
    .limit(1);
  if (consentRows[0]?.state !== "granted") {
    return fail(
      "This seeker hasn't granted document-sharing consent. We can't release the file.",
    );
  }

  const url = await signedDocumentUrl(row.docKey);
  if (!url) return fail("Couldn't generate a download link. Try again.");

  await logAccess({
    kind: "profile.document.download",
    actor: session.id,
    subject: row.profileId,
    meta: {
      orgId: session.orgId,
      handle: row.handle,
      qualificationId: row.qualificationId,
      title: row.title,
    },
  });

  const orgNameRow = await db
    .select({ name: schema.organizations.name })
    .from(schema.organizations)
    .where(eq(schema.organizations.id, session.orgId))
    .limit(1);
  const orgName = orgNameRow[0]?.name ?? "An employer";

  await createNotification({
    userId: row.userId,
    kind: "document.downloaded",
    title: `${orgName} downloaded one of your documents`,
    body: `${row.title}  every download is audit-logged on your activity timeline.`,
    link: "/dashboard/activity",
    meta: {
      orgId: session.orgId,
      orgName,
      qualificationId: row.qualificationId,
      title: row.title,
    },
  });

  return ok({ url });
}
