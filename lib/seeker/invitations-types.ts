/**
 * Phase 9.8.5  Shared types + label catalog for the seeker
 * invitation surfaces.
 *
 * Lives in a plain module (not `"use server"`) because the runtime
 * label constants are imported by client islands  the
 * `InvitationResponseIsland` decline-reason picker needs the same
 * canonical labels the Server Action uses in its notification body.
 */

export type InvitationStateSeeker =
  | "invited"
  | "accepted"
  | "accepted_with_notice"
  | "declined"
  | "reconsidering"
  | "withdrawn"
  | "expired"
  // The employer's ONE answer to a decline. Accept, or decline and
  // that is final; they cannot offer twice.
  | "offer_made";

export type DeclineReasonValue =
  | "already_employed"
  | "salary_not_competitive"
  | "location_not_feasible"
  | "skills_mismatch"
  | "role_not_what_im_looking_for"
  | "other";

export const DECLINE_REASON_LABEL: Record<DeclineReasonValue, string> = {
  already_employed: "I'm already employed",
  salary_not_competitive: "The salary isn't competitive",
  location_not_feasible: "The location isn't feasible for me",
  skills_mismatch: "The skills don't match what I do",
  role_not_what_im_looking_for: "Not the kind of role I'm looking for",
  other: "Other (please add a short note)",
};

/** Row shape returned to the seeker dashboard. The employer side has a
 *  richer row in `lib/employer/invitations.ts`; here we expose only
 *  what the seeker needs to make a response decision. */
export interface SeekerInvitationRow {
  id: string;
  state: InvitationStateSeeker;
  /** Phase 34  provenance: an employer invited you, or you applied
   *  yourself via a public Self Apply link. Drives the "You applied"
   *  framing on the inbox + detail (honest both directions). */
  origin: "employer_invite" | "self_apply";
  invitedAt: string;
  expiresAt: string | null;
  respondedAt: string | null;
  noticePeriodMonths: number | null;
  declineReason: DeclineReasonValue | null;
  declineNote: string | null;
  /** The counter-offer message, when the employer answered a decline.
   *  Employer-authored content, shown verbatim. */
  offerNote: string | null;
  offerMadeAt: string | null;
  vacancyId: string;
  vacancyTitle: string;
  professionSlug: string;
  /**
   * Phase 13.9  nullable. NULL = "Any province (remote / hybrid)";
   * render via `formatVacancyLocation`. Snapshots captured
   * pre-Phase-13.9 are always non-null (column was NOT NULL then).
   */
  provinceSlug: string | null;
  citySlug: string | null;
  /**
   * Phase 13.9  drives the location formatter when provinceSlug is
   * null ("Any province  Remote / Hybrid" etc.). Stored as the
   * Postgres text[] column, surfaced here as unknown so the
   * server-component renderers can cast to `WorkAvailabilityKind[]`
   * if needed.
   */
  workAvailability: unknown;
  seniority: string | null;
  description: string | null;
  orgId: string;
  orgName: string;
  /**
   * Phase 11.3.5  verification tier of the inviting org. Surfaced on
   * the seeker's invitation card + detail so the seeker can tell at a
   * glance whether this is a Sebenza-verified employer.
   */
  orgVerification: "unverified" | "pending" | "verified" | "rejected";
  /** 2026-08-22  agency attribution (docs/RECRUITER_CLIENT_PLAN.md).
   *  When orgKind is recruitment_agency and clientName is set, the UI
   *  reads "recruiting for {clientName}" framed as the agency's claim. */
  orgKind: string;
  clientName: string | null;
  /** 2026-12-13  set only when the agency keeps the client's name
   *  private; clientName is then always null. The agency's own words. */
  clientDescription: string | null;
  /**
   * Phase 9.21  vacancy-side season window. Surfaced on the seeker
   * detail page when present so the seeker can read the months before
   * accepting / declining. NULL when the vacancy didn't declare a
   * window (D0  blank means no constraint). The seeker never has a
   * window of their own (D2); this is read-only context.
   */
  seasonalWindow: import("@/lib/mock/types").SeasonalWindow | null;
  /**
   * Phase 11.3.4  vacancy spec frozen at invitation-send time. Null
   * for pre-migration invitations; the UI falls back to the live
   * `description` + a "may have changed" annotation.
   */
  vacancySnapshot: VacancySnapshot | null;
}

/**
 * Phase 11.3.4  the frozen-at-send-time vacancy snapshot shape. Mirrors
 * the relevant subset of `vacancies` columns the seeker needs to
 * evaluate the role. Stored as jsonb on `vacancy_invitations`; the
 * jsonb column is typed as `unknown` server-side  pass through a
 * runtime guard before rendering.
 */
export interface VacancySnapshot {
  title: string;
  description: string | null;
  professionSlug: string;
  /**
   * Phase 13.9  nullable. Snapshots captured pre-Phase-13.9 always
   * have a non-null province (the column was NOT NULL then); newer
   * snapshots may be null when the vacancy was created with the
   * "Any province" option.
   */
  provinceSlug: string | null;
  citySlug: string | null;
  seniority: string | null;
  skillSlugs: string[];
  /** "Any one of" groups over skillSlugs. Absent on snapshots taken
   *  before 2026-12-13; read it through skillRequirements(), which
   *  treats a missing or odd value as "no groups". */
  skillAnyOf?: string[][];
  workAvailability: string[];
  minYearsExperience: number | null;
  minNqfLevel: number | null;
  salaryBand: string | null;
  /** ISO timestamp the snapshot was captured. */
  capturedAt: string;
}

export function isVacancySnapshot(v: unknown): v is VacancySnapshot {
  if (!v || typeof v !== "object") return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r["title"] === "string" &&
    typeof r["professionSlug"] === "string" &&
    // Phase 13.9  provinceSlug may be string OR null
    (typeof r["provinceSlug"] === "string" || r["provinceSlug"] === null) &&
    Array.isArray(r["skillSlugs"]) &&
    typeof r["capturedAt"] === "string"
  );
}
