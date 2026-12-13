"use server";

/**
 * The link holder's answer on a shortlist page (2026-12-13).
 *
 * Deliberately public: the person reading a shortlist link has no
 * Sebenza account. The unguessable token is the proof, exactly as on
 * the employment verification page, and the answer is a form POST from
 * a button (a mail scanner opening the link records nothing).
 *
 * What an answer is: an opinion for the sender ("interested" or "not
 * now"). It changes nothing about the candidate, reveals nothing, and
 * is never a hiring record.
 */

import { revalidatePath } from "next/cache";
import { logAccess } from "@/lib/audit";
import { notifyOrgMembers } from "@/lib/notifications/server";
import { enforce } from "@/lib/rate-limit";
import { isShareResponse, recordShareResponse } from "@/lib/vacancy/shares";

export type ShortlistAnswerResult =
  | { ok: true }
  | { ok: false; reason: "unavailable" | "slow_down" };

export async function answerShortlist(input: {
  token: string;
  invitationId: string;
  response: string;
}): Promise<ShortlistAnswerResult> {
  const token = typeof input?.token === "string" ? input.token : "";
  const invitationId =
    typeof input?.invitationId === "string" ? input.invitationId : "";
  if (!token || !invitationId || !isShareResponse(input?.response)) {
    return { ok: false, reason: "unavailable" };
  }

  const budget = await enforce("shortlist-respond", token);
  if (!budget.ok) return { ok: false, reason: "slow_down" };

  const result = await recordShareResponse(token, invitationId, input.response);
  if (!result.ok) return { ok: false, reason: "unavailable" };

  if (result.changed) {
    await logAccess({
      kind: "vacancy.share.respond",
      actor: "anonymous",
      subject: result.shareId,
      meta: {
        orgId: result.organizationId,
        vacancyId: result.vacancyId,
        invitationId,
        response: input.response,
      },
    });
    await notifyOrgMembers(result.organizationId, {
      kind: "vacancy.share.response",
      title:
        input.response === "interested"
          ? `Your shortlist for "${result.vacancyTitle}" got an "interested"`
          : `Your shortlist for "${result.vacancyTitle}" got a "not now"`,
      body: "Open the vacancy to see who it was for.",
      link: `/employer/vacancies/${result.vacancyId}`,
      meta: { vacancyId: result.vacancyId, shareId: result.shareId },
      dedupeKey: `${result.shareId}:${invitationId}:${input.response}`,
    });
  }

  revalidatePath(`/shortlist/${token}`);
  return { ok: true };
}
