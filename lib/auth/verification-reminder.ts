import "server-only";

import { auth } from "@/lib/auth/server";
import {
  verificationMailContext,
  type VerificationMailContext,
} from "@/lib/auth/verification-mail";
import type { VerifyReminderVariant } from "@/lib/email/templates/verify-reminder";

/** An account unconfirmed for longer than this gets the "waiting" wording. */
export const WAITING_AFTER_DAYS = 7;

export function reminderVariantFor(
  createdAt: Date,
  now: Date = new Date(),
): VerifyReminderVariant {
  const days = (now.getTime() - createdAt.getTime()) / 86_400_000;
  return days > WAITING_AFTER_DAYS ? "waiting" : "reminder";
}

/**
 * Email a FRESH confirmation link to an unconfirmed account, worded as a
 * reminder. Returns true only when the mail transport accepted it.
 *
 * NOT a Server Action and never to be exported from a "use server" file:
 * it sends mail to any address handed to it. Callers are the cron job
 * (CRON_SECRET) and the admin action (verifyAdmin).
 */
export async function sendVerificationReminder(input: {
  email: string;
  variant: VerifyReminderVariant;
  promiseOnce: boolean;
}): Promise<boolean> {
  const store: VerificationMailContext = {
    variant: input.variant,
    promiseOnce: input.promiseOnce,
    sent: false,
  };
  try {
    await verificationMailContext.run(store, () =>
      auth.api.sendVerificationEmail({
        body: { email: input.email, callbackURL: "/dashboard" },
        asResponse: false,
      }),
    );
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error("[auth] verification reminder failed:", e);
    return false;
  }
  return store.sent;
}
