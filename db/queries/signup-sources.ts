import "server-only";

import { and, eq, gte, isNull, ne, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { channelOf } from "@/lib/attribution/source";

export interface SignupSourceSummary {
  days: number;
  total: number;
  /** Accounts created before source capture existed, or with nothing to record. */
  channels: Array<{ channel: string; seekers: number; employers: number }>;
  towns: Array<{ town: string; seekers: number }>;
  /** Sign-ups that followed a seeker's share link, by the SHARER's town slug. */
  sharedFrom: Array<{ town: string; signups: number }>;
}

/**
 * Where recent sign-ups came from, and which towns they are in. Counts
 * only: no names, no rows. Admin overview reads this.
 */
export async function signupSourceSummary(days = 90): Promise<SignupSourceSummary> {
  const db = getDb();
  const since = new Date(Date.now() - days * 86_400_000);
  const rows = await db
    .select({
      role: schema.appUser.role,
      referrerHost: schema.signupSources.referrerHost,
      utmSource: schema.signupSources.utmSource,
      utmCampaign: schema.signupSources.utmCampaign,
      utmContent: schema.signupSources.utmContent,
      recorded: sql<boolean>`${schema.signupSources.userId} IS NOT NULL`,
      city: schema.profiles.city,
      province: schema.profiles.province,
    })
    .from(schema.appUser)
    .leftJoin(
      schema.signupSources,
      eq(schema.signupSources.userId, schema.appUser.id),
    )
    .leftJoin(schema.profiles, eq(schema.profiles.userId, schema.appUser.id))
    .where(
      and(
        gte(schema.appUser.createdAt, since),
        isNull(schema.appUser.deletedAt),
        ne(schema.appUser.role, "admin"),
      ),
    );

  const channels = new Map<string, { seekers: number; employers: number }>();
  const towns = new Map<string, number>();
  const sharedFrom = new Map<string, number>();
  for (const r of rows) {
    const channel = channelOf(
      r.recorded
        ? { referrerHost: r.referrerHost, utmSource: r.utmSource }
        : null,
    );
    const c = channels.get(channel) ?? { seekers: 0, employers: 0 };
    if (r.role === "employer") c.employers += 1;
    else c.seekers += 1;
    channels.set(channel, c);
    if (r.utmCampaign === "seeker-invite") {
      const from = r.utmContent ?? "town not given";
      sharedFrom.set(from, (sharedFrom.get(from) ?? 0) + 1);
    }
    if (r.role === "seeker") {
      const town =
        [r.city?.trim(), r.province?.trim()].filter(Boolean).join(", ") ||
        "No town given";
      towns.set(town, (towns.get(town) ?? 0) + 1);
    }
  }
  return {
    days,
    total: rows.length,
    channels: [...channels.entries()]
      .map(([channel, v]) => ({ channel, ...v }))
      .sort((a, b) => b.seekers + b.employers - (a.seekers + a.employers)),
    towns: [...towns.entries()]
      .map(([town, seekers]) => ({ town, seekers }))
      .sort((a, b) => b.seekers - a.seekers)
      .slice(0, 8),
    sharedFrom: [...sharedFrom.entries()]
      .map(([town, signups]) => ({ town, signups }))
      .sort((a, b) => b.signups - a.signups)
      .slice(0, 8),
  };
}
