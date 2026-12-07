import "server-only";

/**
 * Server half of the "also known as" feature (migration 0082). The pure
 * matching lives in lib/skills/normalize.ts and
 * lib/taxonomy/profession-normalize.ts; this file reads and writes the
 * alias columns and applies a new profession alias to profiles that
 * already carry that wording.
 */

import { eq, inArray, sql } from "drizzle-orm";
import type { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { normalizeSkillText } from "@/lib/skills/normalize";
import {
  buildProfessionResolver,
  type ProfessionResolver,
} from "@/lib/taxonomy/profession-normalize";

type Db = ReturnType<typeof getDb>;

const ALIAS_CAP = 12;

export async function loadProfessionRows(db: Db) {
  return db
    .select({
      slug: schema.professions.slug,
      label: schema.professions.label,
      aliases: schema.professions.aliases,
    })
    .from(schema.professions);
}

export async function loadProfessionResolver(db: Db): Promise<{
  resolver: ProfessionResolver;
  labels: string[];
}> {
  const rows = await loadProfessionRows(db);
  return {
    resolver: buildProfessionResolver(rows),
    labels: rows.map((r) => r.label),
  };
}

/** Merge new aliases into the existing list: skip anything that equals
 *  the label itself once normalised, skip duplicates, cap the list. */
function mergeAliases(
  label: string,
  existing: readonly string[],
  incoming: readonly string[],
): string[] {
  const seen = new Set<string>([normalizeSkillText(label)]);
  const out: string[] = [];
  for (const raw of [...existing, ...incoming]) {
    const s = raw.trim().replace(/\s+/g, " ");
    const key = normalizeSkillText(s);
    if (key.length < 2 || s.length > 80 || seen.has(key)) continue;
    seen.add(key);
    out.push(s);
    if (out.length >= ALIAS_CAP) break;
  }
  return out;
}

/** Add aliases to a skill. Returns the stored list. */
export async function addSkillAliases(
  db: Db,
  slug: string,
  incoming: readonly string[],
  opts: { replace?: boolean } = {},
): Promise<string[]> {
  const rows = await db
    .select({ label: schema.skills.label, aliases: schema.skills.aliases })
    .from(schema.skills)
    .where(eq(schema.skills.slug, slug))
    .limit(1);
  const row = rows[0];
  if (!row) return [];
  const next = mergeAliases(row.label, opts.replace ? [] : row.aliases, incoming);
  await db
    .update(schema.skills)
    .set({ aliases: next })
    .where(eq(schema.skills.slug, slug));
  return next;
}

/**
 * Add aliases to a profession AND move every profile whose headline is
 * one of those wordings (case and symbols ignored) onto the canonical
 * label, so people who typed the alias before it was recorded are
 * found too. Returns the stored list and the number of profiles moved.
 */
export async function addProfessionAliases(
  db: Db,
  slug: string,
  incoming: readonly string[],
  opts: { replace?: boolean } = {},
): Promise<{ aliases: string[]; profilesMoved: number }> {
  const rows = await db
    .select({
      label: schema.professions.label,
      aliases: schema.professions.aliases,
    })
    .from(schema.professions)
    .where(eq(schema.professions.slug, slug))
    .limit(1);
  const row = rows[0];
  if (!row) return { aliases: [], profilesMoved: 0 };
  const next = mergeAliases(row.label, opts.replace ? [] : row.aliases, incoming);
  await db
    .update(schema.professions)
    .set({ aliases: next })
    .where(eq(schema.professions.slug, slug));

  const keys = next.map((a) => normalizeSkillText(a)).filter((k) => k.length >= 2);
  if (keys.length === 0) return { aliases: next, profilesMoved: 0 };
  const moved = await db
    .update(schema.profiles)
    .set({ profession: row.label })
    .where(
      inArray(
        sql<string>`regexp_replace(lower(${schema.profiles.profession}), '[^a-z0-9]+', '', 'g')`,
        keys,
      ),
    )
    .returning({ id: schema.profiles.id });
  return { aliases: next, profilesMoved: moved.length };
}
