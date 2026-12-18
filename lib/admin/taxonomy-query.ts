/**
 * Phase 7  Read-side loaders for the admin taxonomy page.
 *
 * Lives separately from `lib/admin/taxonomy.ts` because that file is
 * `"use server"` (Server Actions only).
 */

import "server-only";
import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { asc, eq, isNotNull, sql } from "drizzle-orm";
import { CITY_OPTIONS } from "@/lib/geo/city-options";
import { verifyAdmin } from "@/lib/auth/dal";

export interface TaxonomyRowDb {
  slug: string;
  label: string;
  provinceSlug?: string;
  provinceLabel?: string;
  /** Skills + professions (0082): "also known as" names. */
  aliases?: string[];
}

export interface TaxonomyData {
  skills: TaxonomyRowDb[];
  professions: TaxonomyRowDb[];
  provinces: TaxonomyRowDb[];
  cities: TaxonomyRowDb[];
}

export async function loadTaxonomy(): Promise<TaxonomyData> {
  await verifyAdmin();
  const db = getDb();

  const [skillsRows, profRows, provRows, cityRows] = await Promise.all([
    db
      .select({
        slug: schema.skills.slug,
        label: schema.skills.label,
        category: schema.skills.category,
        aliases: schema.skills.aliases,
      })
      .from(schema.skills)
      .orderBy(asc(schema.skills.label)),
    db
      .select({
        slug: schema.professions.slug,
        label: schema.professions.label,
        aliases: schema.professions.aliases,
      })
      .from(schema.professions)
      .orderBy(asc(schema.professions.label)),
    db
      .select({ slug: schema.provinces.slug, label: schema.provinces.label })
      .from(schema.provinces)
      .orderBy(asc(schema.provinces.label)),
    db
      .select({
        slug: schema.cities.slug,
        label: schema.cities.label,
        provinceSlug: schema.cities.provinceSlug,
        provinceLabel: schema.provinces.label,
      })
      .from(schema.cities)
      .leftJoin(
        schema.provinces,
        eq(schema.provinces.slug, schema.cities.provinceSlug),
      )
      .orderBy(asc(schema.cities.label)),
  ]);

  return {
    skills: skillsRows,
    professions: profRows,
    provinces: provRows,
    cities: cityRows.map((c) => ({
      slug: c.slug,
      label: c.label,
      provinceSlug: c.provinceSlug,
      provinceLabel: c.provinceLabel ?? undefined,
    })),
  };
}

export interface UnlistedWorkTown {
  /** The wording most people used. */
  label: string;
  people: number;
}

/**
 * 2026-12-19: towns people typed under "My town isn't listed" on the
 * "City you work in" picker, with how many people typed each. Wording is
 * compared ignoring case and spacing. Adding the town on this page
 * rewrites those profiles to the new label (addCity).
 */
export async function loadUnlistedWorkTowns(): Promise<UnlistedWorkTown[]> {
  await verifyAdmin();
  const db = getDb();
  const [typed, known] = await Promise.all([
    db
      .select({
        town: schema.profiles.currentRoleCity,
        people: sql<number>`count(*)::int`,
      })
      .from(schema.profiles)
      .where(isNotNull(schema.profiles.currentRoleCity))
      .groupBy(schema.profiles.currentRoleCity),
    db.select({ label: schema.cities.label }).from(schema.cities),
  ]);
  const key = (v: string) => v.trim().toLowerCase().replace(/\s+/g, " ");
  const listed = new Set<string>([
    ...CITY_OPTIONS.map((c) => key(c.label)),
    ...known.map((c) => key(c.label)),
  ]);
  const groups = new Map<string, { people: number; wordings: Map<string, number> }>();
  for (const row of typed) {
    const raw = row.town?.trim();
    if (!raw || listed.has(key(raw))) continue;
    const g = groups.get(key(raw)) ?? { people: 0, wordings: new Map() };
    g.people += row.people;
    g.wordings.set(raw, (g.wordings.get(raw) ?? 0) + row.people);
    groups.set(key(raw), g);
  }
  return [...groups.values()]
    .map((g) => ({
      label: [...g.wordings.entries()].sort((a, b) => b[1] - a[1])[0]![0],
      people: g.people,
    }))
    .sort((a, b) => b.people - a.people || a.label.localeCompare(b.label, "en"));
}
