/**
 * Vacancy matching rebuild (2026-12-06, founder call): required skills
 * RANK candidates, they never exclude one.
 *
 * Before the rebuild the profession label and every required skill
 * label were concatenated into one free-text query, and
 * websearch_to_tsquery ANDs every word. Each skill an employer added
 * made the list shorter, and a five-skill vacancy matched only people
 * holding all five. The properties worth locking down:
 *
 *   - adding required skills never changes WHO is in the exact set;
 *   - inside each band, more required skills held = higher on the list;
 *   - people just outside the exact set come back as close matches,
 *     labelled with the reason, and never overlap the exact set;
 *   - the honest-supply count agrees with the list (it used to keep a
 *     drifted copy of the WHERE clause that returned 0 for
 *     KwaZulu-Natal);
 *   - one page view records ONE search_events row, not two.
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

const EMPLOYER = {
  id: "user_naledi-k",
  email: "naledi.khumalo@discovery.co.za",
  role: "employer",
  orgId: "org_discovery-bank",
  orgRole: "owner",
  orgVerified: true,
};

vi.mock("@/lib/auth/dal", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/auth/dal")>();
  return {
    ...original,
    getSessionUser: vi.fn(async () => EMPLOYER),
    verifySession: vi.fn(async () => EMPLOYER),
    verifyRole: vi.fn(async () => EMPLOYER),
    verifyEmployer: vi.fn(async () => EMPLOYER),
    verifyOrgVerified: vi.fn(async () => EMPLOYER),
  };
});
vi.mock("next/cache", async (importOriginal) => {
  // Partial mock. The Next data cache does not exist in the test
  // runner, so unstable_cache becomes a pass-through: the matcher then
  // reads the LIVE taxonomy from the test database, as it does in prod.
  const original = await importOriginal<typeof import("next/cache")>();
  return {
    ...original,
    unstable_cache: (fn: (...args: unknown[]) => unknown) => fn,
    revalidatePath: vi.fn(),
    revalidateTag: vi.fn(),
  };
});

import { inArray, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { matchVacancyCandidates } from "@/lib/employer/vacancies";

const db = getDb();
const SKILLS = ["node", "typescript", "aws"];

const V = {
  plain: "vac_matchtest-plain",
  skilled: "vac_matchtest-skilled",
  senior: "vac_matchtest-senior",
  helpdesk: "vac_matchtest-helpdesk",
  kzn: "vac_matchtest-kzn",
};

async function makeVacancy(
  id: string,
  over: Partial<typeof schema.vacancies.$inferInsert>,
) {
  await db.insert(schema.vacancies).values({
    id,
    organizationId: EMPLOYER.orgId,
    createdByUserId: EMPLOYER.id,
    title: `Match test ${id}`,
    professionSlug: "software-developer",
    provinceSlug: "gauteng",
    status: "open",
    ...over,
  });
}

beforeAll(async () => {
  await db.delete(schema.vacancies).where(inArray(schema.vacancies.id, Object.values(V)));
  await makeVacancy(V.plain, {});
  await makeVacancy(V.skilled, { skillSlugs: SKILLS });
  await makeVacancy(V.senior, { skillSlugs: SKILLS, seniority: "senior" });
  await makeVacancy(V.helpdesk, {
    professionSlug: "help-desk",
    skillSlugs: ["node", "typescript"],
  });
  await makeVacancy(V.kzn, {
    professionSlug: "nurse",
    provinceSlug: "kwazulu-natal",
  });
});

afterAll(async () => {
  await db.delete(schema.vacancies).where(inArray(schema.vacancies.id, Object.values(V)));
});

describe("skills rank, they do not exclude", () => {
  test("adding required skills leaves the exact set unchanged", async () => {
    const plain = await matchVacancyCandidates(V.plain);
    const skilled = await matchVacancyCandidates(V.skilled);
    expect(plain).not.toBeNull();
    expect(skilled).not.toBeNull();
    expect(plain!.candidates.length).toBeGreaterThan(5);
    expect(skilled!.candidates.map((c) => c.handle).sort()).toEqual(
      plain!.candidates.map((c) => c.handle).sort(),
    );
    expect(skilled!.counts.total).toBe(plain!.counts.total);
  });

  test("more required skills held ranks higher inside each band", async () => {
    const res = await matchVacancyCandidates(V.skilled);
    const rows = res!.candidates;
    // The list must actually discriminate, or the assertion is vacuous.
    expect(new Set(rows.map((r) => r.matchedSkillCount)).size).toBeGreaterThan(1);
    expect(Math.max(...rows.map((r) => r.matchedSkillCount))).toBeLessThanOrEqual(
      SKILLS.length,
    );
    const band = (r: (typeof rows)[number]) =>
      `${r.isCitizen ? 0 : 1}:${r.profession.toLowerCase() === "software developer" ? 0 : 1}`;
    for (let i = 1; i < rows.length; i++) {
      const prev = rows[i - 1]!;
      const cur = rows[i]!;
      if (band(prev) !== band(cur)) continue;
      expect(prev.matchedSkillCount).toBeGreaterThanOrEqual(cur.matchedSkillCount);
    }
  });
});

describe("close matches", () => {
  test("same profession at another level is a labelled close match", async () => {
    const res = await matchVacancyCandidates(V.senior);
    const exact = res!.candidates;
    const close = res!.closeMatches;
    expect(exact.length).toBeGreaterThan(0);
    expect(exact.every((c) => c.seniority === "senior")).toBe(true);

    const level = close.filter((c) => c.closeReason === "level");
    expect(level.length).toBeGreaterThan(0);
    expect(level.every((c) => c.seniority !== "senior")).toBe(true);

    // Never in both lists, and never counted in the supply line.
    const exactHandles = new Set(exact.map((c) => c.handle));
    expect(close.some((c) => exactHandles.has(c.handle))).toBe(false);
    expect(res!.counts.total).toBe(exact.length);
  });

  test("another profession with enough shared skills surfaces when nobody matches exactly", async () => {
    const res = await matchVacancyCandidates(V.helpdesk);
    expect(res!.candidates).toHaveLength(0);
    expect(res!.counts.total).toBe(0);
    const close = res!.closeMatches;
    expect(close.length).toBeGreaterThan(0);
    expect(close.every((c) => c.closeReason === "skills")).toBe(true);
    expect(close.every((c) => c.matchedSkillCount >= 1)).toBe(true);
    expect(close.every((c) => c.province === "Gauteng")).toBe(true);
  });

  test("a vacancy with no skills and no level has no close matches", async () => {
    const res = await matchVacancyCandidates(V.plain);
    expect(res!.closeMatches).toHaveLength(0);
  });
});

describe("honest supply", () => {
  test("the count agrees with the list for a hyphenated province", async () => {
    const res = await matchVacancyCandidates(V.kzn);
    expect(res!.candidates.length).toBeGreaterThan(0);
    expect(res!.counts.total).toBe(res!.candidates.length);
  });

  test("one match view writes one search_events row", async () => {
    const count = async () =>
      Number(
        (
          (await db.execute(sql`SELECT COUNT(*)::int AS n FROM search_events`)) as unknown as {
            rows: Array<{ n: number }>;
          }
        ).rows[0]!.n,
      );
    const before = await count();
    await matchVacancyCandidates(V.senior);
    expect((await count()) - before).toBe(1);
  });
});

describe("search total", () => {
  test("total is the full match set, not the size of the capped page", async () => {
    const { searchProfilesQuery } = await import("@/db/queries/profiles");
    const all = await searchProfilesQuery({});
    const page = await searchProfilesQuery({}, { limit: 3, recordEvent: false });
    expect(page.profiles).toHaveLength(3);
    expect(page.total).toBe(all.total);
    expect(page.total).toBeGreaterThan(3);
  });
});
