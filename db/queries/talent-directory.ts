import "server-only";

import { cache } from "react";
import { and, eq, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { PROVINCES } from "@/lib/mock/taxonomy";
import { citySlugFor, provinceSlugFor } from "@/lib/geo/canonical";
import { normalizeSkillText } from "@/lib/skills/normalize";

/**
 * The public talent directory (2026-12-07): how many searchable people
 * the register holds per town and per profession. Feeds the town and
 * profession pages, the employer page and the sitemap.
 *
 * Honesty + privacy rules baked in:
 *   - counts only people who granted `searchability` and are not
 *     deleted (the same people /search and the sitemap already show)
 *   - a town or profession gets a page only from DIRECTORY_MIN people
 *     up, so no page is ever built around one or two individuals and
 *     no page is thin
 *   - towns must be in the taxonomy and professions in the professions
 *     table: free text never becomes a public URL
 */
export const DIRECTORY_MIN = 5;

export interface DirectoryTown {
  citySlug: string;
  cityLabel: string;
  provinceSlug: string;
  provinceLabel: string;
  count: number;
  /** Professions in this town, most common first (canonical only). */
  professions: Array<{ slug: string; label: string; count: number }>;
}

export interface DirectoryProfession {
  slug: string;
  label: string;
  count: number;
  towns: Array<{ citySlug: string; cityLabel: string; provinceSlug: string; count: number }>;
}

export interface TalentDirectory {
  total: number;
  towns: DirectoryTown[];
  professions: DirectoryProfession[];
}

export const getTalentDirectory = cache(async (): Promise<TalentDirectory> => {
  const db = getDb();
  const [rows, professions] = await Promise.all([
    db
      .select({
        city: schema.profiles.city,
        province: schema.profiles.province,
        profession: schema.profiles.profession,
        n: sql<number>`count(*)::int`,
      })
      .from(schema.profiles)
      .innerJoin(
        schema.consents,
        and(
          eq(schema.consents.userId, schema.profiles.userId),
          eq(schema.consents.purpose, "searchability"),
          eq(schema.consents.state, "granted"),
        ),
      )
      .where(isNull(schema.profiles.deletedAt))
      .groupBy(
        schema.profiles.city,
        schema.profiles.province,
        schema.profiles.profession,
      ),
    db
      .select({ slug: schema.professions.slug, label: schema.professions.label })
      .from(schema.professions),
  ]);

  const professionByKey = new Map(
    professions.map((p) => [normalizeSkillText(p.label), p]),
  );
  const towns = new Map<string, DirectoryTown>();
  const byProfession = new Map<string, DirectoryProfession>();
  let total = 0;

  for (const r of rows) {
    const n = Number(r.n);
    total += n;
    const provinceSlug = provinceSlugFor(r.province);
    const citySlug = provinceSlug ? citySlugFor(r.city, provinceSlug) : null;
    const province = PROVINCES.find((p) => p.slug === provinceSlug);
    const city = province?.cities.find((c) => c.slug === citySlug);
    const profession = professionByKey.get(normalizeSkillText(r.profession ?? ""));

    if (province && city) {
      const town =
        towns.get(city.slug) ??
        ({
          citySlug: city.slug,
          cityLabel: city.label,
          provinceSlug: province.slug,
          provinceLabel: province.label,
          count: 0,
          professions: [],
        } satisfies DirectoryTown);
      town.count += n;
      if (profession) {
        const hit = town.professions.find((p) => p.slug === profession.slug);
        if (hit) hit.count += n;
        else town.professions.push({ ...profession, count: n });
      }
      towns.set(city.slug, town);
    }
    if (profession) {
      const entry =
        byProfession.get(profession.slug) ??
        ({ ...profession, count: 0, towns: [] } satisfies DirectoryProfession);
      entry.count += n;
      if (province && city) {
        const hit = entry.towns.find((t) => t.citySlug === city.slug);
        if (hit) hit.count += n;
        else
          entry.towns.push({
            citySlug: city.slug,
            cityLabel: city.label,
            provinceSlug: province.slug,
            count: n,
          });
      }
      byProfession.set(profession.slug, entry);
    }
  }

  const desc = <T extends { count: number }>(a: T, b: T) => b.count - a.count;
  return {
    total,
    towns: [...towns.values()]
      .filter((t) => t.count >= DIRECTORY_MIN)
      .map((t) => ({ ...t, professions: t.professions.sort(desc) }))
      .sort(desc),
    professions: [...byProfession.values()]
      .filter((p) => p.count >= DIRECTORY_MIN)
      .map((p) => ({ ...p, towns: p.towns.sort(desc) }))
      .sort(desc),
  };
});
