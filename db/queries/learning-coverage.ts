/**
 * "What should we write a course for next?" for /admin/learning-paths.
 *
 * Takes the roles real seekers hold, reads each role's blueprint (core +
 * expected skills) and lists the skills that no live learning path
 * teaches, ordered by how many seekers' roles need them. Aggregate
 * counts only: no seeker is identified.
 */

import { isNull, sql } from "drizzle-orm";

import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import {
  getBlueprintRows,
  professionSlugForLabel,
} from "@/db/queries/blueprints";

export interface CoverageGap {
  slug: string;
  label: string;
  /** Seekers whose role has this skill as core or expected. */
  seekers: number;
  /** Up to three role names, for the admin's context. */
  roles: string[];
}

export async function listLearningCoverageGaps(
  limit = 16,
): Promise<{ gaps: CoverageGap[]; coveredCount: number; neededCount: number }> {
  const db = getDb();
  const [professionRows, skillRows, pathRows] = await Promise.all([
    db
      .select({
        profession: schema.profiles.profession,
        n: sql<number>`COUNT(*)::int`,
      })
      .from(schema.profiles)
      .where(isNull(schema.profiles.deletedAt))
      .groupBy(schema.profiles.profession),
    db
      .select({ slug: schema.skills.slug, label: schema.skills.label })
      .from(schema.skills),
    db
      .select({ unlocksSkills: schema.learningPaths.unlocksSkills })
      .from(schema.learningPaths)
      .where(isNull(schema.learningPaths.deletedAt)),
  ]);

  const labelBySlug = new Map(skillRows.map((s) => [s.slug, s.label]));
  const taught = new Set(
    pathRows.flatMap((p) => p.unlocksSkills.map((s) => s.trim().toLowerCase())),
  );

  // One blueprint read per role, all at once: read in sequence this made
  // every action on the admin page wait on dozens of round trips.
  const perRole = await Promise.all(
    professionRows
      .filter((row) => !!row.profession)
      .map(async (row) => {
        const slug = await professionSlugForLabel(row.profession);
        if (!slug) return null;
        const { rows } = await getBlueprintRows(slug);
        return { profession: row.profession, n: row.n, rows };
      }),
  );
  const need = new Map<string, { seekers: number; roles: Set<string> }>();
  for (const role of perRole) {
    if (!role) continue;
    for (const r of role.rows) {
      if (r.tier === "next_level") continue;
      const entry = need.get(r.skillSlug) ?? { seekers: 0, roles: new Set() };
      entry.seekers += role.n;
      entry.roles.add(role.profession);
      need.set(r.skillSlug, entry);
    }
  }

  let coveredCount = 0;
  const gaps: CoverageGap[] = [];
  for (const [slug, entry] of need) {
    const label = labelBySlug.get(slug);
    if (!label) continue; // not in the live taxonomy: cannot be taught honestly
    if (taught.has(label.toLowerCase())) {
      coveredCount += 1;
      continue;
    }
    gaps.push({
      slug,
      label,
      seekers: entry.seekers,
      roles: [...entry.roles].slice(0, 3),
    });
  }
  gaps.sort((a, b) => b.seekers - a.seekers || a.label.localeCompare(b.label));
  return {
    gaps: gaps.slice(0, limit),
    coveredCount,
    neededCount: coveredCount + gaps.length,
  };
}
