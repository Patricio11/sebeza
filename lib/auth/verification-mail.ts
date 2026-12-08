/**
 * 2026-12-08: lets a caller choose the wording of a confirmation email
 * without building the link itself.
 *
 * The auth library owns the confirmation token: the only supported way
 * to get a fresh link is `auth.api.sendVerificationEmail`, which calls
 * the `sendVerificationEmail` callback in lib/auth/server.ts with the
 * finished URL. This store rides along that call, so the callback can
 * swap the standard "verify your email" template for a reminder and
 * report back whether the mail was actually handed to the transport
 * (the library swallows the outcome so that callers cannot probe which
 * addresses exist).
 *
 * Outside a `run`, the store is empty and the callback behaves exactly
 * as it always has.
 */

import { AsyncLocalStorage } from "node:async_hooks";
import type { VerifyReminderVariant } from "@/lib/email/templates/verify-reminder";

export interface VerificationMailContext {
  variant: VerifyReminderVariant;
  promiseOnce: boolean;
  /** Set by the callback once the transport accepted the message. */
  sent: boolean;
}

export const verificationMailContext =
  new AsyncLocalStorage<VerificationMailContext>();
