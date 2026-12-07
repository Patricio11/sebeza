/**
 * Does this search look like someone hunting for a JOB rather than an
 * employer looking for a person?
 *
 * The register's search bar finds people. In late 2026 the search log
 * filled with "pep mabeskraal", "sun city hotel receptionist
 * learnership", "curro yes business support": work seekers who took
 * Sebenza for a job board, found nothing they could apply to, and left.
 * When a search reads like that, /search explains what Sebenza is and
 * points to the free profile instead of leaving them at a dead end.
 *
 * Pure and deliberately conservative: it only decides whether to SHOW A
 * HINT. It never changes results or ranking.
 */

const JOB_WORDS =
  /\b(jobs?|vacanc(?:y|ies)|learnerships?|internships?|apprenticeships?|bursar(?:y|ies)|hiring|recruiting|recruitment|careers?|apply|application|applications|opening|openings|posts?|umsebenzi|imisebenzi|werk|poste|yes programme|yes program|sassa|epwp)\b/i;

export function looksLikeJobHunt(query: string | null | undefined): boolean {
  const q = (query ?? "").trim();
  if (q.length < 3) return false;
  return JOB_WORDS.test(q);
}

/**
 * Whether to show the "Sebenza is not a job board" hint.
 *   - never to employers, admins or government viewers (they are the
 *     ones the search is for)
 *   - to everyone else when the search reads like a job hunt, or when a
 *     typed search found nobody (the usual sign of searching for a
 *     company or a vacancy)
 */
export function shouldShowJobSeekerHint(input: {
  query: string | null | undefined;
  total: number;
  viewerRole: string | null;
}): boolean {
  if (input.viewerRole && input.viewerRole !== "seeker") return false;
  const q = (input.query ?? "").trim();
  if (looksLikeJobHunt(q)) return true;
  return q.length >= 3 && input.total === 0;
}
