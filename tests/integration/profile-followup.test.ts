/**
 * 2026-12-09: the one profile follow-up (migration 0088) and the admin
 * town outreach loaders.
 *
 *   - the daily job follows up only on nudges sent after the "only
 *     reminder" promise was dropped, ten days later, once
 *   - an administrator's town update reaches thin, confirmed profiles in
 *     that town once, and never a profile that already had a follow-up
 *   - the leaflet link carries the tag the admin overview reads
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { and, eq, inArray } from "drizzle-orm";

vi.mock("next/cache", async (importOriginal) => {
  const original = await importOriginal<typeof import("next/cache")>();
  return { ...original, revalidatePath: vi.fn(), revalidateTag: vi.fn() };
});
const ADMIN = { id: "user_pf_admin", role: "admin" as const, email: "pf-admin@example.co.za" };
vi.mock("@/lib/auth/dal", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/auth/dal")>();
  return { ...original, verifyAdmin: vi.fn(async () => ADMIN) };
});

import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { GET } from "@/app/api/cron/profile-followup/route";
import { sendTownProfileUpdate } from "@/lib/admin/outreach-actions";
import { leafletTargetUrl, outreachOverview, outreachTown } from "@/lib/admin/outreach";
import {
  autoFollowupDue,
  NUDGE_PROMISE_ENDED_AT,
} from "@/lib/seeker/profile-followup";
import type { ProfileGapRow } from "@/db/queries/profile-gaps";

const db = getDb();
const CRON_SECRET = process.env.CRON_SECRET ?? "";
const DAY = 86_400_000;
const KIND = "profile.completeness.followup";

/** Seed fixtures we borrow and restore. */
const A = { profile: "prof_lerato-n", user: "user_lerato-n" };
const B = { profile: "prof_andile-z", user: "user_andile-z" };
const PROFILES = [A.profile, B.profile];
const USERS = [A.user, B.user];

type Saved = {
  id: string;
  city: string;
  province: string;
  bio: string | null;
  profilePhotoUrl: string | null;
  memberSince: Date;
  profileCompleteNotifiedAt: Date | null;
  profileFollowupSentAt: Date | null;
};
let saved: Saved[] = [];

function run() {
  return GET(
    new Request("http://localhost/api/cron/profile-followup", {
      headers: { authorization: `Bearer ${CRON_SECRET}` },
    }),
  );
}

async function followups(userId: string): Promise<number> {
  const rows = await db
    .select({ id: schema.notifications.id })
    .from(schema.notifications)
    .where(and(eq(schema.notifications.userId, userId), eq(schema.notifications.kind, KIND)));
  return rows.length;
}

async function marker(profileId: string): Promise<Date | null> {
  const [r] = await db
    .select({ at: schema.profiles.profileFollowupSentAt })
    .from(schema.profiles)
    .where(eq(schema.profiles.id, profileId));
  return r?.at ?? null;
}

/** Thin (no summary), in Rustenburg, with the first nudge at `nudgedAt`. */
async function stage(profileId: string, nudgedAt: Date | null) {
  await db
    .update(schema.profiles)
    .set({
      city: "Rustenburg",
      province: "North West",
      bio: "",
      memberSince: new Date(Date.now() - 40 * DAY),
      profileCompleteNotifiedAt: nudgedAt,
      profileFollowupSentAt: null,
    })
    .where(eq(schema.profiles.id, profileId));
}

async function clearBell() {
  await db
    .delete(schema.notifications)
    .where(and(inArray(schema.notifications.userId, USERS), eq(schema.notifications.kind, KIND)));
}

beforeAll(async () => {
  saved = await db
    .select({
      id: schema.profiles.id,
      city: schema.profiles.city,
      province: schema.profiles.province,
      bio: schema.profiles.bio,
      profilePhotoUrl: schema.profiles.profilePhotoUrl,
      memberSince: schema.profiles.memberSince,
      profileCompleteNotifiedAt: schema.profiles.profileCompleteNotifiedAt,
      profileFollowupSentAt: schema.profiles.profileFollowupSentAt,
    })
    .from(schema.profiles)
    .where(inArray(schema.profiles.id, PROFILES));
  await clearBell();
});

afterAll(async () => {
  for (const { id, ...rest } of saved) {
    await db.update(schema.profiles).set(rest).where(eq(schema.profiles.id, id));
  }
  await clearBell();
});

describe("profile-followup cron", () => {
  test("refuses without the cron secret", async () => {
    const res = await GET(new Request("http://localhost/api/cron/profile-followup"));
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  test("keeps the old promise: a nudge sent before the wording changed is never followed up", async () => {
    await stage(A.profile, new Date(NUDGE_PROMISE_ENDED_AT.getTime() - 20 * DAY));
    await run();
    expect(await followups(A.user)).toBe(0);
    expect(await marker(A.profile)).toBeNull();
  });

  test("waits ten days after the first nudge", async () => {
    // "Now" in the test run is after the cutoff only if the suite runs
    // after 2026-12-09; a three-day-old nudge is too recent either way.
    await stage(A.profile, new Date(Date.now() - 3 * DAY));
    await run();
    expect(await followups(A.user)).toBe(0);
  });
});

describe("autoFollowupDue", () => {
  const nudgedAt = new Date(NUDGE_PROMISE_ENDED_AT.getTime() + DAY);
  const base: ProfileGapRow = {
    profileId: "p",
    userId: "u",
    displayName: "Test",
    profession: null,
    cityLabel: "Rustenburg",
    citySlug: "rustenburg",
    provinceLabel: "North West",
    completeness: 20,
    memberSince: new Date(nudgedAt.getTime() - DAY),
    nudgedAt,
    followupSentAt: null,
    emailVerified: true,
    suspended: false,
    gaps: ["photo"],
  };
  const at = (days: number) => new Date(nudgedAt.getTime() + days * DAY);

  test("is due ten days after a nudge sent since the wording changed", () => {
    expect(autoFollowupDue(base, at(9))).toBe(false);
    expect(autoFollowupDue(base, at(10))).toBe(true);
  });

  test("is never due for a finished, already followed-up, unconfirmed or suspended profile", () => {
    expect(autoFollowupDue({ ...base, gaps: [] }, at(30))).toBe(false);
    expect(autoFollowupDue({ ...base, followupSentAt: at(1) }, at(30))).toBe(false);
    expect(autoFollowupDue({ ...base, emailVerified: false }, at(30))).toBe(false);
    expect(autoFollowupDue({ ...base, suspended: true }, at(30))).toBe(false);
    expect(autoFollowupDue({ ...base, nudgedAt: null }, at(30))).toBe(false);
  });
});

describe("sendTownProfileUpdate", () => {
  test("needs the administrator to confirm the statement is true", async () => {
    await stage(A.profile, null);
    const res = await sendTownProfileUpdate({ citySlug: "rustenburg", confirmed: false });
    expect(res.ok).toBe(false);
    expect(await followups(A.user)).toBe(0);
  });

  test("reaches thin, confirmed profiles in that town, names the town, and marks them", async () => {
    await stage(A.profile, new Date(NUDGE_PROMISE_ENDED_AT.getTime() - 20 * DAY));
    await stage(B.profile, null);
    const res = await sendTownProfileUpdate({ citySlug: "rustenburg", confirmed: true });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.sent).toBeGreaterThanOrEqual(2);

    expect(await followups(A.user)).toBe(1);
    expect(await followups(B.user)).toBe(1);
    expect(await marker(A.profile)).not.toBeNull();

    const [n] = await db
      .select({ title: schema.notifications.title, meta: schema.notifications.meta })
      .from(schema.notifications)
      .where(and(eq(schema.notifications.userId, A.user), eq(schema.notifications.kind, KIND)));
    expect(n?.title).toBe("Employers in Rustenburg are being invited to Sebenza");
    const meta = n?.meta as { missing?: string[]; town?: string } | null;
    expect(meta?.town).toBe("Rustenburg");
    expect(meta?.missing).toContain("summary");
  });

  test("never sends a second one, from the button or from the job", async () => {
    const again = await sendTownProfileUpdate({ citySlug: "rustenburg", confirmed: true });
    expect(again.ok).toBe(false);
    await run();
    expect(await followups(A.user)).toBe(1);
  });

  test("leaves an unconfirmed address and another town alone", async () => {
    await clearBell();
    await stage(A.profile, null);
    await db.update(schema.appUser).set({ emailVerified: false }).where(eq(schema.appUser.id, A.user));
    try {
      await sendTownProfileUpdate({ citySlug: "rustenburg", confirmed: true });
      expect(await followups(A.user)).toBe(0);
      expect(await marker(A.profile)).toBeNull();
    } finally {
      await db.update(schema.appUser).set({ emailVerified: true }).where(eq(schema.appUser.id, A.user));
    }
    const other = await sendTownProfileUpdate({ citySlug: "welkom", confirmed: true });
    expect(other.ok).toBe(false);
    expect(await followups(A.user)).toBe(0);
  });
});

describe("town outreach loaders", () => {
  test("count people, ready and thin per town, and list who needs help", async () => {
    await stage(A.profile, null);
    const overview = await outreachOverview();
    const town = overview.towns.find((t) => t.citySlug === "rustenburg");
    expect(town).toBeTruthy();
    expect(town!.ready + town!.thin).toBe(town!.people);

    const detail = await outreachTown("rustenburg");
    expect(detail).not.toBeNull();
    const row = detail!.thinRows.find((r) => r.userId === A.user);
    expect(row?.gaps).toContain("summary");
    expect(detail!.leafletUrl).toBe(leafletTargetUrl("rustenburg"));
    expect(await outreachTown("no-such-town")).toBeNull();
  });

  test("the leaflet link carries the tag the overview reads", () => {
    const url = new URL(leafletTargetUrl("rustenburg"));
    expect(url.pathname).toBe("/talent/in/rustenburg");
    expect(url.searchParams.get("utm_source")).toBe("visit");
    expect(url.searchParams.get("utm_campaign")).toBe("rustenburg");
  });
});
