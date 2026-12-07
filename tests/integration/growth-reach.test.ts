/**
 * Reach work of 2026-12-07: sign-up source capture and the public
 * talent directory.
 *
 *   1. A sign-up's source is stored as a host + plain tags only. Junk,
 *      full URLs and anything personal never reach the table, and a bad
 *      payload never throws (a sign-up must not fail over analytics).
 *   2. The directory only ever lists a town or profession with at least
 *      DIRECTORY_MIN searchable people, and what it promises is what
 *      /search then shows: a page that says "12 people in X" must not
 *      link to a search that finds 3.
 */
import { afterEach, describe, expect, test } from "vitest";
import { eq } from "drizzle-orm";

import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { recordSignupSource } from "@/lib/attribution/record";
import { signupSourceSummary } from "@/db/queries/signup-sources";
import { DIRECTORY_MIN, getTalentDirectory } from "@/db/queries/talent-directory";
import { searchProfilesQuery } from "@/db/queries/profiles";

const db = getDb();
const SEEKER_ID = "user_andile-z";

async function stored() {
  return db
    .select()
    .from(schema.signupSources)
    .where(eq(schema.signupSources.userId, SEEKER_ID));
}

afterEach(async () => {
  await db
    .delete(schema.signupSources)
    .where(eq(schema.signupSources.userId, SEEKER_ID));
});

describe("sign-up source capture", () => {
  test("stores the referring host and the share tags, nothing more", async () => {
    await recordSignupSource(SEEKER_ID, {
      referrerHost: "WWW.Google.com",
      utmSource: "whatsapp",
      utmMedium: "share",
      utmCampaign: "seeker-invite",
      utmContent: "rustenburg",
      landingPath: "/",
      email: "someone@example.com",
      extra: { nested: true },
    });
    const rows = await stored();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      referrerHost: "google.com",
      utmSource: "whatsapp",
      utmMedium: "share",
      utmCampaign: "seeker-invite",
      utmContent: "rustenburg",
      landingPath: "/",
    });
    // No column exists for anything else: the row is exactly these keys.
    expect(Object.keys(rows[0]!).sort()).toEqual(
      [
        "createdAt",
        "landingPath",
        "referrerHost",
        "userId",
        "utmCampaign",
        "utmContent",
        "utmMedium",
        "utmSource",
      ].sort(),
    );
  });

  test("the first touch wins: a second write changes nothing", async () => {
    await recordSignupSource(SEEKER_ID, { utmSource: "whatsapp" });
    await recordSignupSource(SEEKER_ID, { utmSource: "facebook" });
    const rows = await stored();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.utmSource).toBe("whatsapp");
  });

  test("junk never throws and never lands", async () => {
    for (const junk of [null, undefined, "x", 42, [], {}, { referrerHost: "<script>" }]) {
      await expect(recordSignupSource(SEEKER_ID, junk)).resolves.toBeUndefined();
    }
    for (const row of await stored()) {
      expect(row.referrerHost ?? "").not.toContain("<");
    }
  });

  test("the admin summary names the channel and the sharer's town", async () => {
    await recordSignupSource(SEEKER_ID, {
      utmSource: "whatsapp",
      utmCampaign: "seeker-invite",
      utmContent: "rustenburg",
    });
    const summary = await signupSourceSummary(36_500);
    expect(summary.total).toBeGreaterThan(0);
    expect(
      summary.channels.find((c) => c.channel === "WhatsApp share")?.seekers,
    ).toBe(1);
    expect(summary.sharedFrom).toContainEqual({ town: "rustenburg", signups: 1 });
    // Everyone else predates capture and says so honestly.
    expect(summary.channels.some((c) => c.channel === "Not recorded")).toBe(true);
  });
});

describe("public talent directory", () => {
  test("lists nothing below the minimum, and only slug-shaped URLs", async () => {
    const directory = await getTalentDirectory();
    expect(directory.total).toBeGreaterThan(0);
    for (const town of directory.towns) {
      expect(town.count).toBeGreaterThanOrEqual(DIRECTORY_MIN);
      expect(town.citySlug).toMatch(/^[a-z0-9-]+$/);
    }
    for (const p of directory.professions) {
      expect(p.count).toBeGreaterThanOrEqual(DIRECTORY_MIN);
      expect(p.slug).toMatch(/^[a-z0-9-]+$/);
    }
  });

  test("a town page's head count is what the search behind it finds", async () => {
    const directory = await getTalentDirectory();
    for (const town of directory.towns) {
      const result = await searchProfilesQuery(
        { province: town.provinceSlug, city: town.citySlug },
        { recordEvent: false, limit: 1 },
      );
      expect(result.total, town.citySlug).toBe(town.count);
    }
  });

  test("a profession page never promises more people than search finds", async () => {
    const directory = await getTalentDirectory();
    for (const p of directory.professions) {
      const result = await searchProfilesQuery(
        { profession: p.label },
        { recordEvent: false, limit: 1 },
      );
      // Search also matches secondary professions, so it may find more.
      expect(result.total, p.slug).toBeGreaterThanOrEqual(p.count);
    }
  });
});
