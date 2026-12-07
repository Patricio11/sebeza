/**
 * /search pages (2026-12-07). The page used to stop at "the top 50 of 80"
 * with no way to reach the rest. A later page is the SAME search: it
 * returns the next rows, the same total, and writes no second demand row.
 */
import { describe, expect, test } from "vitest";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { searchProfilesQuery } from "@/db/queries/profiles";

const db = getDb();

async function eventCount(): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.searchEvents);
  return Number(row!.n);
}

describe("search pagination", () => {
  test("the next page continues where the first stopped", async () => {
    const all = await searchProfilesQuery({ query: "" }, { recordEvent: false });
    expect(all.total).toBeGreaterThanOrEqual(4);

    const one = await searchProfilesQuery(
      { query: "" },
      { limit: 2, recordEvent: false },
    );
    const two = await searchProfilesQuery(
      { query: "" },
      { limit: 2, offset: 2, recordEvent: false },
    );
    expect(one.profiles.map((p) => p.handle)).toEqual(
      all.profiles.slice(0, 2).map((p) => p.handle),
    );
    expect(two.profiles.map((p) => p.handle)).toEqual(
      all.profiles.slice(2, 4).map((p) => p.handle),
    );
    // The total is the whole match set on every page.
    expect(two.total).toBe(all.total);
  });

  test("a later page records no second search event", async () => {
    const before = await eventCount();
    await searchProfilesQuery({ query: "" }, { limit: 2, offset: 2 });
    expect(await eventCount()).toBe(before);
  });
});
