/**
 * Phase 7 (A.4)  Public read-side loaders for the taxonomy.
 *
 * Sign-up forms + search filters read from these so adding a row in
 * /admin/taxonomy surfaces immediately, without a deploy or seed.
 * Falls back to the mock-data constants when the DB query returns
 * nothing (brand-new DB, mock-only dev).
 */

import "server-only";
import { unstable_cache } from "next/cache";
import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { asc, eq } from "drizzle-orm";
import { CITY_OPTIONS, type CityOption } from "@/lib/geo/city-options";
import {
  PROFESSIONS as MOCK_PROFESSIONS,
  SKILLS as MOCK_SKILLS,
} from "@/lib/mock/taxonomy";

export interface TaxonomyOption {
  /** 2026-08-24  present on skills only: technical | professional.
   *  Optional so profession/province options stay untouched. */
  category?: string;
  slug: string;
  label: string;
  /** 0082: admin-recorded "also known as" names, for typeahead and
   *  matching. Absent on mock fallbacks and non-taxonomy options. */
  aliases?: string[];
}

/**
 * Returns every profession in label order. Cached for 5 minutes  the
 * admin Server Actions in `lib/admin/taxonomy.ts` revalidate
 * `/admin/taxonomy`; new entries here surface on the next sign-up
 * page render within that window.
 */
export const getProfessions = unstable_cache(
  async (): Promise<TaxonomyOption[]> => {
    try {
      const db = getDb();
      const rows = await db
        .select({
          slug: schema.professions.slug,
          label: schema.professions.label,
          aliases: schema.professions.aliases,
        })
        .from(schema.professions)
        .orderBy(asc(schema.professions.label));
      if (rows.length > 0) return rows;
    } catch {
      // DB unavailable  fall through to the mock list so the form still renders.
    }
    return MOCK_PROFESSIONS.map((p) => ({ slug: p.slug, label: p.label }));
  },
  ["taxonomy.professions"],
  { revalidate: 300, tags: ["taxonomy"] },
);

/**
 * Phase 23.4  DB-backed skill list, same posture as `getProfessions`. The
 * `skills` table is the authority (grown by /admin/taxonomy AND Phase 19
 * custom-skill canonicalization); the constant is only the empty-DB fallback.
 * Before this, pickers read the frozen constant  a canonicalized skill never
 * appeared in the picker.
 */
export const getSkills = unstable_cache(
  async (): Promise<TaxonomyOption[]> => {
    try {
      const db = getDb();
      const rows = await db
        .select({
          slug: schema.skills.slug,
          label: schema.skills.label,
          category: schema.skills.category,
          aliases: schema.skills.aliases,
        })
        .from(schema.skills)
        .orderBy(asc(schema.skills.label));
      if (rows.length > 0) return rows;
    } catch {
      // DB unavailable  fall through so the form still renders.
    }
    return MOCK_SKILLS.map((s) => ({ slug: s.slug, label: s.label, category: "technical" }));
  },
  ["taxonomy.skills"],
  { revalidate: 300, tags: ["taxonomy"] },
);

/**
 * 2026-12-19: every town for the "City you work in" picker: the built-in
 * list plus towns an admin added on /admin/taxonomy (the `cities`
 * table). The value is the LABEL, the on-disk form. Until this, an
 * admin-added town reached no picker at all.
 */
export const getCityOptions = unstable_cache(
  async (): Promise<CityOption[]> => {
    const byKey = new Map<string, CityOption>(
      CITY_OPTIONS.map((c) => [c.label.trim().toLowerCase(), c]),
    );
    try {
      const db = getDb();
      const rows = await db
        .select({
          label: schema.cities.label,
          province: schema.provinces.label,
        })
        .from(schema.cities)
        .innerJoin(
          schema.provinces,
          eq(schema.provinces.slug, schema.cities.provinceSlug),
        );
      for (const r of rows) {
        const key = r.label.trim().toLowerCase();
        if (!byKey.has(key)) {
          byKey.set(key, { value: r.label, label: r.label, description: r.province });
        }
      }
    } catch {
      // DB unavailable: the built-in list still renders the form.
    }
    return [...byKey.values()].sort((a, b) => a.label.localeCompare(b.label, "en"));
  },
  ["taxonomy.city-options"],
  { revalidate: 300, tags: ["taxonomy"] },
);
