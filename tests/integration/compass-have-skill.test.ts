/**
 * Career compass rebuild (2026-12-06).
 *
 *   - "I already have this" puts a skill on the profile once, as the same
 *     self-attested claim the editor writes, and never overwrites a level
 *     the seeker chose.
 *   - Only a search carrying a verified employer's org is employer demand.
 *     The public search box is used by visitors and job seekers too, and
 *     the compass used to count all of them as "what employers search".
 *
 * Runs as Lerato (seeded Software Developer, Gauteng).
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { and, desc, eq, notInArray } from "drizzle-orm";

const SEEKER = {
  id: "user_lerato-n",
  role: "seeker" as const,
  email: "lerato-n@example.co.za",
};

vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  unstable_cache: (fn: (...args: unknown[]) => unknown) => fn,
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));
vi.mock("@/lib/auth/dal", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/auth/dal")>();
  return { ...original, verifyRole: vi.fn(async () => SEEKER) };
});

import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { markSkillAlreadyHeld } from "@/lib/seeker/have-skill";
import { MAX_PROFILE_SKILLS } from "@/lib/profile/skills-draft";
import { searchProfilesQuery } from "@/db/queries/profiles";

const db = getDb();
const PROFILE = "prof_lerato-n";

type SkillRow = typeof schema.profileSkills.$inferSelect;
let snapshot: SkillRow[] = [];
let spare: string[] = [];

async function mine() {
  return db
    .select()
    .from(schema.profileSkills)
    .where(eq(schema.profileSkills.profileId, PROFILE));
}

async function restore() {
  await db
    .delete(schema.profileSkills)
    .where(eq(schema.profileSkills.profileId, PROFILE));
  if (snapshot.length > 0)
    await db.insert(schema.profileSkills).values(snapshot);
}

beforeAll(async () => {
  snapshot = await mine();
  expect(snapshot.length).toBeGreaterThan(0);
  const held = snapshot.map((r) => r.skillSlug);
  spare = (
    await db
      .select({ slug: schema.skills.slug })
      .from(schema.skills)
      .where(notInArray(schema.skills.slug, held))
      .limit(MAX_PROFILE_SKILLS + 2)
  ).map((r) => r.slug);
  expect(spare.length).toBeGreaterThan(MAX_PROFILE_SKILLS);
});

afterAll(restore);

describe("I already have this", () => {
  test("adds the skill once, self-attested at level 3", async () => {
    const slug = spare[0]!;
    const first = await markSkillAlreadyHeld(slug);
    expect(first).toEqual({ ok: true, added: true });
    const second = await markSkillAlreadyHeld(slug);
    expect(second).toEqual({ ok: true, added: false });

    const rows = (await mine()).filter((r) => r.skillSlug === slug);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.proficiency).toBe(3);
    expect(rows[0]!.provenance).toBe("self_attested");
    expect(rows[0]!.verifiedAt).toBeNull();
    await restore();
  });

  test("never overwrites a level the seeker already chose", async () => {
    const held = snapshot[0]!;
    await db
      .update(schema.profileSkills)
      .set({ proficiency: 5 })
      .where(
        and(
          eq(schema.profileSkills.profileId, PROFILE),
          eq(schema.profileSkills.skillSlug, held.skillSlug),
        ),
      );
    expect(await markSkillAlreadyHeld(held.skillSlug)).toEqual({
      ok: true,
      added: false,
    });
    const row = (await mine()).find((r) => r.skillSlug === held.skillSlug);
    expect(row!.proficiency).toBe(5);
    await restore();
  });

  test("rejects a slug that is not in the live taxonomy", async () => {
    const before = (await mine()).length;
    for (const bad of [
      "not-a-real-skill-zz",
      "",
      "DROP TABLE",
      "a".repeat(200),
    ]) {
      const res = await markSkillAlreadyHeld(bad);
      expect(res.ok).toBe(false);
    }
    expect((await mine()).length).toBe(before);
  });

  test("respects the profile skill cap", async () => {
    const room = MAX_PROFILE_SKILLS - snapshot.length;
    const fill = spare.slice(0, room);
    if (fill.length > 0) {
      await db.insert(schema.profileSkills).values(
        fill.map((skillSlug) => ({
          profileId: PROFILE,
          skillSlug,
          proficiency: 2,
        })),
      );
    }
    expect((await mine()).length).toBe(MAX_PROFILE_SKILLS);
    const res = await markSkillAlreadyHeld(spare[room]!);
    expect(res.ok).toBe(false);
    expect((await mine()).length).toBe(MAX_PROFILE_SKILLS);
    await restore();
  });
});

describe("who searched decides whether it is employer demand", () => {
  async function latestActor(): Promise<string | null> {
    const [row] = await db
      .select({ actor: schema.searchEvents.actorOrgId })
      .from(schema.searchEvents)
      .orderBy(desc(schema.searchEvents.at))
      .limit(1);
    return row?.actor ?? null;
  }

  test("an anonymous search carries no org; a verified employer's does", async () => {
    await searchProfilesQuery({ query: "typescript" });
    expect(await latestActor()).toBeNull();

    await new Promise((r) => setTimeout(r, 15));
    await searchProfilesQuery({
      query: "typescript",
      callerOrgId: "org_discovery-bank",
    });
    expect(await latestActor()).toBe("org_discovery-bank");
  });
});
