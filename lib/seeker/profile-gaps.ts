/**
 * 2026-12-09: the three things an employer reads first, and whether a
 * profile has them.
 *
 * One definition, used by the seeker dashboard checklist, the follow-up
 * reminder, and the admin town outreach page, so "ready for an employer
 * to open" means the same thing everywhere. Pure: no database, no I/O.
 *
 * Deliberately NOT the completeness score. Completeness rewards many
 * fields; this asks only whether the first screen an employer sees is
 * empty. Never use it for ranking or search (equity: a photo must not
 * decide who is found).
 */

export const MIN_SUMMARY_CHARS = 20;
export const MIN_SKILLS = 3;

export type GapKey = "photo" | "summary" | "skills" | "city";

/** Order matters: it is the order the checklist and emails show. */
export const GAP_ORDER: readonly GapKey[] = ["photo", "summary", "skills", "city"];

export const GAP_LABELS: Record<GapKey, string> = {
  photo: "a profile photo",
  summary: "a short summary about you",
  skills: "at least three skills",
  city: "your city or town",
};

export interface GapInput {
  hasPhoto: boolean;
  bio: string | null | undefined;
  skillCount: number;
  city: string | null | undefined;
}

export function cityIsMissing(city: string | null | undefined): boolean {
  return !city || city.trim() === "" || city === "Pending";
}

export function summaryIsMissing(bio: string | null | undefined): boolean {
  return !bio || bio.trim().length < MIN_SUMMARY_CHARS;
}

/** What is still missing, in display order. Empty = ready to be opened. */
export function profileGaps(input: GapInput): GapKey[] {
  const gaps: GapKey[] = [];
  if (!input.hasPhoto) gaps.push("photo");
  if (summaryIsMissing(input.bio)) gaps.push("summary");
  if (input.skillCount < MIN_SKILLS) gaps.push("skills");
  if (cityIsMissing(input.city)) gaps.push("city");
  return gaps;
}

/** "a profile photo, a short summary about you and at least three skills" */
export function gapSentence(gaps: readonly GapKey[]): string {
  const labels = gaps.map((g) => GAP_LABELS[g]);
  if (labels.length <= 1) return labels[0] ?? "";
  return `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
}
