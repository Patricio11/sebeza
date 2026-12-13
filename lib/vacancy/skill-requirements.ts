/**
 * "Any one of" skill requirements on a vacancy (2026-12-13, migration 0089).
 *
 * A vacancy lists skills in `skill_slugs`. Some roles accept alternatives:
 * "React, Angular or Vue" is ONE requirement that any of three skills
 * meets. Before this, each of the three counted on its own, so a strong
 * React developer read as "covers 1 of 3".
 *
 * Storage keeps `skill_slugs` as the full flat list (every reader of
 * demand and display keeps working) and adds `skill_any_of`: groups of
 * two or more slugs that already appear in `skill_slugs`. A requirement
 * is then either one ungrouped skill or one group.
 *
 * Pure module: no database, no server-only import, safe on the client.
 */

/** Most groups one vacancy may hold. */
export const MAX_ANY_OF_GROUPS = 6;
/** Most skills inside one group. */
export const MAX_ANY_OF_SIZE = 8;

/**
 * Clean a stored or submitted `skill_any_of` value against the vacancy's
 * own skill list. Drops anything that is not a list of lists of strings,
 * members that are not on the vacancy, repeats, a skill claimed by an
 * earlier group, and groups left with fewer than two members.
 */
export function sanitizeAnyOf(
  skillSlugs: readonly string[],
  raw: unknown,
): string[][] {
  if (!Array.isArray(raw)) return [];
  const allowed = new Set(skillSlugs);
  const used = new Set<string>();
  const out: string[][] = [];
  for (const candidate of raw) {
    if (out.length >= MAX_ANY_OF_GROUPS) break;
    if (!Array.isArray(candidate)) continue;
    const group: string[] = [];
    for (const member of candidate) {
      if (group.length >= MAX_ANY_OF_SIZE) break;
      if (typeof member !== "string") continue;
      if (!allowed.has(member) || used.has(member) || group.includes(member)) {
        continue;
      }
      group.push(member);
    }
    if (group.length < 2) continue;
    for (const member of group) used.add(member);
    out.push(group);
  }
  return out;
}

/**
 * The vacancy's requirements, in the order the employer listed the
 * skills: one entry per ungrouped skill, one entry per group (placed
 * where its first member sits).
 */
export function skillRequirements(
  skillSlugs: readonly string[],
  anyOf: unknown,
): string[][] {
  const groups = sanitizeAnyOf(skillSlugs, anyOf);
  const groupOf = new Map<string, number>();
  groups.forEach((group, index) => {
    for (const member of group) groupOf.set(member, index);
  });
  const emitted = new Set<number>();
  const seen = new Set<string>();
  const out: string[][] = [];
  for (const slug of skillSlugs) {
    if (seen.has(slug)) continue;
    seen.add(slug);
    const index = groupOf.get(slug);
    if (index === undefined) {
      out.push([slug]);
      continue;
    }
    if (emitted.has(index)) continue;
    emitted.add(index);
    const group = groups[index];
    if (group) out.push(group);
  }
  return out;
}

/** How many requirements the vacancy has (groups count once). */
export function requirementCount(
  skillSlugs: readonly string[],
  anyOf: unknown,
): number {
  return skillRequirements(skillSlugs, anyOf).length;
}

/**
 * The requirements a person does not meet, given the skills they hold.
 * A group is met by any one member, so it never reports its other
 * members as missing.
 */
export function unmetRequirements(
  skillSlugs: readonly string[],
  anyOf: unknown,
  owned: ReadonlySet<string>,
): string[][] {
  return skillRequirements(skillSlugs, anyOf).filter(
    (requirement) => !requirement.some((slug) => owned.has(slug)),
  );
}

/**
 * Split typed text such as "React or Angular or Vue" into its parts.
 * Returns null when the text is not an either/or phrase. Only the word
 * "or" between spaces splits: a slash never does ("CI/CD", "UI/UX" and
 * "TCP/IP" are single skills).
 */
export function splitOrPhrase(text: string): string[] | null {
  const parts = text
    .split(/\s+or\s+/i)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  if (parts.length < 2) return null;
  const unique: string[] = [];
  for (const part of parts) {
    if (!unique.some((u) => u.toLowerCase() === part.toLowerCase())) {
      unique.push(part);
    }
  }
  return unique.length >= 2 ? unique : null;
}

/** Join labels for display: "React, Angular or Vue". */
export function joinAlternatives(labels: readonly string[], orWord: string): string {
  if (labels.length <= 1) return labels[0] ?? "";
  const head = labels.slice(0, -1).join(", ");
  return `${head} ${orWord} ${labels[labels.length - 1]}`;
}
