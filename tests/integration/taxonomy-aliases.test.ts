/**
 * "Also known as" + queue hygiene (migration 0082), against the real
 * database. The founder's queue showed five rows that should never have
 * needed a human: "Re" (autosave caught half a word), "N/A" and "None"
 * (not professions), and two joined lines with no "|" to split on.
 *
 *   - a placeholder is refused, never queued
 *   - a half-typed row is superseded when the seeker finishes typing
 *   - the queue says when a row is no longer on anyone's profile
 *   - merging remembers the wording, and the next seeker who types it
 *     (any casing or symbols) is stored as the canonical label
 *   - the admin can split a line with no separator into edited parts
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";

const ADMIN = { id: "user_sebenza-admin", role: "admin" as const, email: "admin@sebenzasa.com" };
const SEEKER = { id: "user_andile-z", role: "seeker" as const, email: "andile-z@example.co.za" };

vi.mock("@/lib/auth/dal", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/auth/dal")>();
  return {
    ...original,
    getSessionUser: vi.fn(async () => SEEKER),
    verifySession: vi.fn(async () => SEEKER),
    verifyAdmin: vi.fn(async () => ADMIN),
  };
});
vi.mock("@/lib/auth/guard", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/auth/guard")>();
  return { ...original, getSessionUser: vi.fn(async () => SEEKER) };
});
vi.mock("next/cache", async (importOriginal) => {
  const original = await importOriginal<typeof import("next/cache")>();
  return { ...original, revalidatePath: vi.fn(), revalidateTag: vi.fn() };
});

import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { updateProfileBasics } from "@/lib/profile/actions";
import { countMatchesByCitizenship, searchProfilesQuery } from "@/db/queries/profiles";
import {
  listPendingSuggestions,
  mergeTaxonomySuggestion,
  splitTaxonomySuggestion,
} from "@/lib/taxonomy/suggestions";

const HALF = "Qz";
const FULL = "Qzwert Registration Officer";
const VARIANT = "Qzadmn Clrk";
const JOINED = "Cashier and qzpetrol attendant";
const NEW_PART = "Qzpetrol Attendant";
const TEXTS = [HALF, FULL, VARIANT, JOINED, NEW_PART];

type ProfileRow = {
  id: string;
  display_name: string;
  profession: string;
  secondary_professions: string[];
  city: string;
  province: string;
};

function first<T>(r: unknown): T | undefined {
  return (r as { rows?: T[] }).rows?.[0] ?? (r as T[])[0];
}

async function profile(): Promise<ProfileRow> {
  const r = await getDb().execute(sql`
    SELECT id, display_name, profession, secondary_professions, city, province
    FROM profiles WHERE user_id = ${SEEKER.id} AND deleted_at IS NULL LIMIT 1
  `);
  const row = first<ProfileRow>(r);
  if (!row) throw new Error("seeded seeker profile missing");
  return row;
}

async function suggestion(text: string) {
  const r = await getDb().execute(sql`
    SELECT id, state, admin_note FROM taxonomy_suggestions
    WHERE submitted_by_user_id = ${SEEKER.id} AND kind = 'profession'
      AND lower(custom_text) = lower(${text})
    ORDER BY submitted_at DESC LIMIT 1
  `);
  return first<{ id: string; state: string; admin_note: string | null }>(r);
}

async function save(profession: string) {
  return updateProfileBasics({
    displayName: original.display_name,
    profession,
    secondaryProfessions: [],
    seniority: null,
    city: original.city,
    province: original.province,
    nationality: "ZA",
    bio: null,
    yearsExperience: null,
  });
}

let original: ProfileRow;
let target: { slug: string; label: string; aliases: string[] };
let cashierLabel: string;

beforeAll(async () => {
  original = await profile();
  const db = getDb();
  const rows = await db
    .select({
      slug: schema.professions.slug,
      label: schema.professions.label,
      aliases: schema.professions.aliases,
    })
    .from(schema.professions);
  const clerk = rows.find((r) => r.slug === "admin-clerk");
  const cashier = rows.find((r) => r.label.toLowerCase() === "cashier");
  if (!clerk || !cashier) throw new Error("seeded professions missing");
  target = clerk;
  cashierLabel = cashier.label;
});

afterAll(async () => {
  const db = getDb();
  await db
    .update(schema.profiles)
    .set({
      profession: original.profession,
      secondaryProfessions: original.secondary_professions ?? [],
    })
    .where(eq(schema.profiles.id, original.id));
  await db
    .update(schema.professions)
    .set({ aliases: target.aliases })
    .where(eq(schema.professions.slug, target.slug));
  for (const t of TEXTS) {
    await db.execute(sql`DELETE FROM taxonomy_suggestions WHERE lower(custom_text) = lower(${t})`);
    await db.execute(sql`DELETE FROM professions WHERE lower(label) = lower(${t})`);
  }
});

describe("queue hygiene", () => {
  test("a placeholder is refused and never queued", async () => {
    for (const text of ["N/A", "None", "n.a."]) {
      const res = await save(text);
      expect(res.ok, text).toBe(false);
      expect(await suggestion(text), text).toBeUndefined();
    }
    expect((await profile()).profession).toBe(original.profession);
  });

  test("a half-typed row is superseded once the seeker finishes typing", async () => {
    expect((await save(HALF)).ok).toBe(true);
    expect((await suggestion(HALF))?.state).toBe("pending");

    expect((await save(FULL)).ok).toBe(true);
    const half = await suggestion(HALF);
    expect(half?.state).toBe("rejected");
    expect(half?.admin_note).toContain("Superseded");
    expect((await suggestion(FULL))?.state).toBe("pending");
  });

  test("the queue flags a row nobody carries any more", async () => {
    const id = `tx_${randomUUID()}`;
    await getDb().execute(sql`
      INSERT INTO taxonomy_suggestions (id, kind, custom_text, submitted_by_user_id)
      VALUES (${id}, 'profession', ${HALF}, ${SEEKER.id})
    `);
    const rows = await listPendingSuggestions("profession");
    expect(rows.find((r) => r.id === id)?.staleNote).toBe(FULL);
    // The row they DO carry is live, not stale.
    expect(
      rows.find((r) => r.customText.toLowerCase() === FULL.toLowerCase())?.staleNote,
    ).toBeNull();
    await getDb().execute(sql`DELETE FROM taxonomy_suggestions WHERE id = ${id}`);
  });
});

describe("also known as", () => {
  test("merge remembers the wording; the next person who types it is canonical", async () => {
    expect((await save(VARIANT)).ok).toBe(true);
    const row = await suggestion(VARIANT);
    expect(row?.state).toBe("pending");

    const merged = await mergeTaxonomySuggestion({
      suggestionId: row!.id,
      targetSlug: target.slug,
    });
    expect(merged.ok, merged.ok ? "" : merged.message).toBe(true);
    expect((await profile()).profession).toBe(target.label);

    const stored = await getDb()
      .select({ aliases: schema.professions.aliases })
      .from(schema.professions)
      .where(eq(schema.professions.slug, target.slug));
    expect(stored[0]?.aliases).toContain(VARIANT);

    // Someone else's turn: different casing, stray symbols.
    expect((await save(FULL)).ok).toBe(true);
    const res = await save("  qzadmn-CLRK. ");
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.profession).toBe(target.label);
    expect((await profile()).profession).toBe(target.label);
    // And it raised no new row for the admin.
    expect((await suggestion("qzadmn-CLRK."))?.state).toBeUndefined();
    expect((await suggestion(VARIANT))?.state).toBe("merged");
  });

  test("a label typed in the wrong case is stored as the canonical label", async () => {
    const res = await save(target.label.toUpperCase());
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.profession).toBe(target.label);
  });
});

describe("admin split with edited parts", () => {
  test("a line with no separator becomes headline + extra profession on the same profile", async () => {
    const db = getDb();
    await db.execute(sql`
      UPDATE profiles SET profession = ${JOINED}, secondary_professions = '{}'::text[]
      WHERE id = ${original.id}
    `);
    const id = `tx_${randomUUID()}`;
    await db.execute(sql`
      INSERT INTO taxonomy_suggestions (id, kind, custom_text, submitted_by_user_id)
      VALUES (${id}, 'profession', ${JOINED}, ${SEEKER.id})
    `);

    const res = await splitTaxonomySuggestion({
      suggestionId: id,
      parts: ["cashier", NEW_PART],
    });
    expect(res.ok, res.ok ? "" : res.message).toBe(true);
    if (res.ok) {
      expect(res.parts).toEqual([cashierLabel, NEW_PART]);
      expect(res.profilesUpdated).toBe(1);
      expect(res.rowsCreated).toBe(1); // only the part that is not in the list
    }
    const p = await profile();
    expect(p.profession).toBe(cashierLabel);
    expect(p.secondary_professions).toEqual([NEW_PART]);
    expect((await suggestion(NEW_PART))?.state).toBe("pending");
    expect((await suggestion(JOINED))?.state).toBe("merged");
  });

  test("one usable part is not a split", async () => {
    const id = `tx_${randomUUID()}`;
    await getDb().execute(sql`
      INSERT INTO taxonomy_suggestions (id, kind, custom_text, submitted_by_user_id)
      VALUES (${id}, 'profession', ${JOINED}, ${SEEKER.id})
    `);
    const res = await splitTaxonomySuggestion({ suggestionId: id, parts: ["Cashier", "N/A"] });
    expect(res.ok).toBe(false);
    await getDb().execute(sql`DELETE FROM taxonomy_suggestions WHERE id = ${id}`);
  });
});

describe("the match itself ignores wording", () => {
  // Profiles written straight to the table, as if they predate every
  // tidy-up: nothing canonicalised them, and they must still be found.
  async function foundWith(stored: string, secondary: string[] = []) {
    await getDb()
      .update(schema.profiles)
      .set({ profession: stored, secondaryProfessions: secondary })
      .where(eq(schema.profiles.id, original.id));
    const { profiles } = await searchProfilesQuery(
      { profession: target.label },
      { recordEvent: false, limit: 200 },
    );
    return profiles.find((p) => p.handle === "andile-z");
  }

  test.each(["administrative clerk", "ADMINISTRATIVE  CLERK.", "admin-clerk", "Administrator", "office admin"])(
    "a seeker stored as %s is found for the canonical profession",
    async (stored) => {
      expect(await foundWith(stored), stored).toBeTruthy();
    },
  );

  test("a secondary profession in another wording counts too", async () => {
    expect(await foundWith(cashierLabel, ["admin CLERK"])).toBeTruthy();
  });

  test("a different profession is still not matched", async () => {
    expect(await foundWith(cashierLabel)).toBeUndefined();
  });

  test("the supply count agrees with the list", async () => {
    await foundWith("administrator");
    const filters = { profession: target.label };
    const { total } = await searchProfilesQuery(filters, { recordEvent: false, limit: 200 });
    const counted = await countMatchesByCitizenship(filters);
    expect(counted.total).toBe(total);
    expect(total).toBeGreaterThanOrEqual(1);
  });

  test("an employer can search by the alias as well", async () => {
    await foundWith(target.label);
    const { profiles } = await searchProfilesQuery(
      { profession: "ADMIN clerk" },
      { recordEvent: false, limit: 200 },
    );
    expect(profiles.some((p) => p.handle === "andile-z")).toBe(true);
  });
});
