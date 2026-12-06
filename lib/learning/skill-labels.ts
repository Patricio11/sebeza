/**
 * A learning path reaches a seeker only when one of its "unlocks" names
 * equals a skill label in the taxonomy (the compass matches on labels).
 * A typo or an invented name ("Kubernetes basics", "Cash Handling
 * Skills") therefore hides the course from everyone, silently. This is
 * the one place that turns typed names into taxonomy labels and reports
 * the ones that are not skills.
 */

export interface SkillRef {
  slug: string;
  label: string;
}

export function canonicaliseSkillLabels(
  typed: ReadonlyArray<string>,
  skills: ReadonlyArray<SkillRef>,
): { canonical: string[]; unmatched: string[] } {
  const byKey = new Map<string, string>();
  for (const s of skills) {
    byKey.set(s.label.trim().toLowerCase(), s.label);
    byKey.set(s.slug.trim().toLowerCase(), s.label);
  }
  const canonical: string[] = [];
  const unmatched: string[] = [];
  for (const raw of typed) {
    const name = raw.trim();
    if (!name) continue;
    const hit = byKey.get(name.toLowerCase());
    if (hit) {
      if (!canonical.includes(hit)) canonical.push(hit);
    } else if (!unmatched.includes(name)) {
      unmatched.push(name);
    }
  }
  return { canonical, unmatched };
}
