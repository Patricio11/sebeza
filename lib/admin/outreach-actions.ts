"use server";

/**
 * 2026-12-09: the one write on /admin/outreach.
 *
 * sendTownProfileUpdate tells the people in ONE town whose profiles are
 * still missing the basics that employers there are being introduced to
 * Sebenza, and names what each of them is missing. It is the profile
 * follow-up (once ever per profile, migration 0088) with a town opening.
 *
 * The message says "we are introducing Sebenza to businesses in <town>".
 * That has to be true when it is sent: the page makes the administrator
 * confirm it. A `"use server"` export is a public endpoint, so
 * verifyAdmin() is the first await.
 */

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { verifyAdmin } from "@/lib/auth/dal";
import { loadProfileGapRows } from "@/db/queries/profile-gaps";
import { sendProfileFollowup, townUpdateDue } from "@/lib/seeker/profile-followup";

export type TownUpdateResult =
  | { ok: true; sent: number }
  | { ok: false; message: string };

const schema = z.object({
  citySlug: z.string().trim().min(1).max(80).regex(/^[a-z0-9-]+$/),
  /** The administrator ticked "this is true for this town". */
  confirmed: z.literal(true, { error: "Confirm the statement before sending." }),
});

const MAX_PER_SEND = 500;

export async function sendTownProfileUpdate(input: {
  citySlug: string;
  confirmed: boolean;
}): Promise<TownUpdateResult> {
  const session = await verifyAdmin();
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { citySlug } = parsed.data;

  const now = new Date();
  const due = (await loadProfileGapRows())
    .filter((r) => r.citySlug === citySlug && townUpdateDue(r, now))
    .slice(0, MAX_PER_SEND);
  if (due.length === 0) {
    return {
      ok: false,
      message:
        "Nobody in this town is waiting for an update. Everyone has either finished the basics or already had their one follow-up.",
    };
  }

  const town = due[0]!.cityLabel ?? citySlug;
  let sent = 0;
  for (const row of due) {
    try {
      if (await sendProfileFollowup({ row, at: now, actor: session.id, town })) sent++;
    } catch (e) {
      // eslint-disable-next-line no-console
      console.error(`[outreach] town update failed for ${row.profileId}:`, e);
    }
  }

  revalidatePath("/admin/outreach");
  return { ok: true, sent };
}
