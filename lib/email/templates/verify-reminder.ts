/**
 * 2026-12-08: the "confirm your email" follow-up.
 *
 * Sent with a FRESH link, because the one from sign-up lasts 24 hours
 * and has expired by the time anyone needs reminding. Two wordings:
 *
 *   - "reminder": the day-after automatic nudge, or an administrator
 *     sending a link to a recent sign-up.
 *   - "waiting":  an account that has sat unconfirmed for more than a
 *     week. The person may barely remember signing up, so the email
 *     says what Sebenza is before it asks for anything.
 *
 * English only: there is no stored language per user yet (known gap,
 * same as every other account email).
 */

import { emailShell, escapeHtml } from "./shell";

export type VerifyReminderVariant = "reminder" | "waiting";

const EYEBROW =
  "font-size:11px;letter-spacing:.24em;text-transform:uppercase;color:#003d1f;margin:16px 0 8px;";
const H1 =
  "font-family:'Fraunces',Georgia,serif;font-size:30px;line-height:1.12;margin:0 0 16px;color:#14110d;";
const P = "font-size:16px;line-height:1.6;margin:0 0 20px;color:#14110d;";
const BTN =
  "display:inline-block;background:#14110d;color:#fbf8f0;text-decoration:none;padding:14px 24px;border-radius:9999px;font-weight:500;";
const SMALL = "font-size:13px;line-height:1.6;color:#5a5249;margin:0;";
const FOOT =
  "font-size:12px;line-height:1.6;color:#5a5249;margin:24px 0 0;font-style:italic;";

export function verifyReminderEmail(input: {
  name: string;
  url: string;
  variant: VerifyReminderVariant;
  /** True only for the automatic job, which never sends a second one. */
  promiseOnce: boolean;
}): { subject: string; html: string } {
  const name = escapeHtml(input.name);
  const { url } = input;

  const subject =
    input.variant === "waiting"
      ? "Your Sebenza profile is waiting for you"
      : "One step left: confirm your email for Sebenza";

  const intro =
    input.variant === "waiting"
      ? `
    <p style="${EYEBROW}">Your profile is waiting</p>
    <h1 style="${H1}">You started a Sebenza profile, ${name}.</h1>
    <p style="${P}">
      Sebenza is the free register where South African employers find people
      who are ready to work. You signed up a while ago, but one step was left:
      confirming this email address. Until that is done you cannot sign in,
      and employers cannot find you.
    </p>
    <p style="${P}">
      Tap the button to confirm and pick up where you stopped. The link works
      for 24 hours.
    </p>`
      : `
    <p style="${EYEBROW}">One step left</p>
    <h1 style="${H1}">Confirm your email to finish signing up, ${name}.</h1>
    <p style="${P}">
      Your Sebenza account is saved, but this email address has not been
      confirmed yet. Until it is, you cannot sign in and employers cannot
      find you.
    </p>
    <p style="${P}">
      The first link we sent has expired, so here is a new one. It works for
      24 hours.
    </p>`;

  const once = input.promiseOnce
    ? `<p style="${SMALL}margin-top:16px;">This is the only reminder we will send.</p>`
    : "";

  const html = emailShell(`${intro}
    <p style="margin:0 0 24px;">
      <a href="${url}" style="${BTN}">Confirm my email</a>
    </p>
    <p style="${SMALL}">
      If the button does not work, paste this link into your browser:<br/>
      <span style="word-break:break-all;color:#006b3c;">${url}</span>
    </p>
    ${once}
    <p style="${FOOT}">
      Did not sign up for Sebenza? You can ignore this email. Nobody can use
      the account without this confirmation.
    </p>
  `);

  return { subject, html };
}
