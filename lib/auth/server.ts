/**
 * Better Auth server instance.
 *
 * Email + password + email verification + password reset. 2FA enforcement is
 * deferred to Phase 7 (see `docs/PHASE_2_PLAN.md` re-check #3).
 *
 * Schema mapping (see `db/schema.ts`):
 *   - Better Auth `user`        → `app_user` table
 *   - Better Auth `session`     → `session` table
 *   - Better Auth `account`     → `account` table
 *   - Better Auth `verification`→ `verification` table
 *
 * The `app_user` table carries an extra `role` column (`seeker | employer |
 * admin`)  Better Auth exposes it through `additionalFields` so the user
 * object on the client/server carries `user.role`.
 */

import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins/two-factor";
import { createAuthMiddleware, APIError, isAPIError } from "better-auth/api";
import { and, eq, gt, sql } from "drizzle-orm";
import { configuredIpHeaders } from "@/lib/rate-limit/ip-headers";
import {
  recordSecurityEventFromRequest,
  subjectHashFor,
} from "@/lib/security/events";
import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { sendEmail } from "@/lib/email/send";
import { verifyReminderEmail } from "@/lib/email/templates/verify-reminder";
import { verificationMailContext } from "@/lib/auth/verification-mail";

const db = getDb();

const appUrl = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";

/**
 * 2026-12-07 (security audit): per-ACCOUNT second-factor lockout.
 *
 * Better Auth ends a pending second-factor attempt after 5 wrong codes,
 * but nothing stopped an attacker who already holds the password from
 * simply starting again: password step, 5 more guesses, repeat. At the
 * library's own pace that is roughly 130 000 guesses a day against a
 * one-in-a-million code, i.e. a realistic chance of getting in within
 * days. The per-IP limits do not help against a patient attacker or a
 * rotating address.
 *
 * So the password step itself is refused once an account has started
 * SECOND_FACTOR_MAX_OPEN challenges in the window without finishing
 * one. A successful second factor clears the count. This is keyed on
 * the account, which is normally a lockout weapon, but it can only be
 * triggered by someone who already knows the password: at that point
 * a short lock (and a high-severity row on /admin/security) is exactly
 * what the real owner wants.
 */
const SECOND_FACTOR_MAX_OPEN = 6;
const SECOND_FACTOR_WINDOW_MS = 15 * 60 * 1000;

async function openSecondFactorChallenges(subjectHash: string): Promise<number> {
  try {
    const rows = await db
      .select({
        total: sql<number>`COALESCE(SUM(${schema.securityEvents.count}), 0)::int`,
      })
      .from(schema.securityEvents)
      .where(
        and(
          eq(schema.securityEvents.kind, "auth.2fa.challenge"),
          eq(schema.securityEvents.subjectHash, subjectHash),
          gt(
            schema.securityEvents.lastAt,
            new Date(Date.now() - SECOND_FACTOR_WINDOW_MS),
          ),
        ),
      );
    return rows[0]?.total ?? 0;
  } catch (e) {
    // The lock is an extra layer; a lookup failure must not take sign-in
    // down with it. The 5-wrong-codes cap and the IP limits still apply.
    console.error("[auth] second-factor lock lookup failed:", e);
    return 0;
  }
}

async function clearSecondFactorChallenges(subjectHash: string): Promise<void> {
  try {
    await db
      .delete(schema.securityEvents)
      .where(
        and(
          eq(schema.securityEvents.kind, "auth.2fa.challenge"),
          eq(schema.securityEvents.subjectHash, subjectHash),
        ),
      );
  } catch (e) {
    console.error("[auth] clearing second-factor challenges failed:", e);
  }
}

/** The request-shaped object the security recorder reads headers from. */
function hookRequest(ctx: {
  request?: Request;
  headers?: Headers;
  path?: string;
}): { headers: { get(name: string): string | null }; url?: string } | null {
  if (ctx.request) return ctx.request;
  if (ctx.headers) return { headers: ctx.headers };
  return null;
}

export const auth = betterAuth({
  baseURL: appUrl,
  secret: process.env.BETTER_AUTH_SECRET,
  // Origins Better Auth will accept sign-in / sign-up requests from.
  // Without this dev sign-ins can fail with CSRF-style errors when the
  // request origin doesn't match the configured baseURL exactly.
  // Phase 32.3.7 (security remediation)  localhost is a DEV-ONLY
  // trusted origin. This list is what Better Auth's origin-check
  // middleware validates `callbackURL` / `redirectTo` /
  // `errorCallbackURL` against, and `/api/auth/*` is publicly mounted, 
  // so shipping localhost meant production accepted `http://localhost:*`
  // as a legitimate post-auth redirect target and request origin.
  trustedOrigins:
    process.env.NODE_ENV === "production"
      ? [appUrl]
      : [appUrl, "http://localhost:3000", "http://localhost:3001"],

  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      // Map Better Auth's default model names to our tables.
      user: schema.appUser,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
      twoFactor: schema.twoFactor,
    },
  }),

  // Carry the `role` column through Better Auth's user object.
  user: {
    additionalFields: {
      role: {
        type: "string",
        required: false,
        defaultValue: "seeker",
        input: false, // never settable from client sign-up, server-set only
      },
    },
  },

  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    autoSignIn: false,
    minPasswordLength: 10,
    maxPasswordLength: 128,
    // Phase 32.2.3 (security remediation)  a password reset MUST kill
    // every other session. Without this, the classic recovery flow
    // failed at exactly the moment it matters: a user who notices a
    // compromise and resets their password left the attacker's stolen
    // cookie working for the rest of its 30-day life. The reset page has
    // always TOLD the user "you'll be signed out of any other devices"
    // (app/[locale]/(auth)/reset-password/page.tsx)  so this was a
    // broken promise as well as a security gap.
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await sendEmail({
        to: user.email,
        subject: "Reset your Sebenza password",
        html: resetPasswordEmail({ name: user.name || user.email, url }),
      });
    },
  },

  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    expiresIn: 60 * 60 * 24, // 24 hours
    sendVerificationEmail: async ({ user, url }) => {
      // 2026-12-08: a reminder (daily job or an administrator) reuses
      // this callback for the fresh link and only swaps the wording.
      const reminder = verificationMailContext.getStore();
      if (reminder) {
        const mail = verifyReminderEmail({
          name: user.name || user.email,
          url,
          variant: reminder.variant,
          promiseOnce: reminder.promiseOnce,
        });
        await sendEmail({ to: user.email, subject: mail.subject, html: mail.html });
        reminder.sent = true;
        return;
      }
      await sendEmail({
        to: user.email,
        subject: "Verify your email, Sebenza",
        html: verifyEmailTemplate({ name: user.name || user.email, url }),
      });
    },
    /**
     * Phase 32.4  the welcome email fires HERE, not at sign-up, so it
     * only ever reaches an address the user has proven they control.
     *
     * Deliberately non-fatal: a mail failure must never break account
     * verification. The user has done their part; losing the welcome
     * note is an annoyance, being unable to verify is a broken product.
     */
    afterEmailVerification: async (user) => {
      try {
        const { sendWelcomeEmail } = await import("@/lib/email/welcome");
        await sendWelcomeEmail({
          userId: user.id,
          email: user.email,
          name: user.name || user.email,
        });
      } catch (e) {
        console.error("[auth] welcome email failed (non-fatal):", e);
      }
    },
  },

  session: {
    expiresIn: 60 * 60 * 24 * 30, // 30 days
    updateAge: 60 * 60 * 24, // refresh once a day on use
    cookieCache: {
      enabled: true,
      // Phase 32.2.1 (security remediation)  was 5 minutes. While the
      // cache is warm, `getSession` rebuilds the session from a signed
      // cookie without touching the DB, so a suspension / role change /
      // session revocation stays invisible for the whole window. 60s
      // keeps the read-path win while bounding that blind spot to one
      // minute; the DAL's moderation re-check (which DOES hit the DB)
      // then closes it on the next request.
      maxAge: 60,
    },
  },

  /**
   * 2026-12-07 (security audit): the app drives every auth flow through
   * Server Actions (`auth.api.*`), which carry the consent, age and
   * terms checks, the moderation gate and the app's own rate limits.
   * The same operations were ALSO reachable as raw HTTP endpoints under
   * /api/auth/*, where none of that runs: the pen test created an
   * account with no age check, no consent and no terms through
   * /api/auth/sign-up/email. Nothing in the browser calls these, so they
   * are switched off. `disabledPaths` only affects the HTTP router;
   * server-side `auth.api.*` calls keep working.
   *
   * Still served: /sign-out (the sign-out button), /get-session,
   * /verify-email and /reset-password/:token (links in emails).
   */
  disabledPaths: [
    "/sign-up/email",
    "/sign-in/email",
    "/request-password-reset",
    "/forget-password",
    "/reset-password",
    "/send-verification-email",
    "/update-user",
    "/change-password",
    "/change-email",
    "/delete-user",
    "/two-factor/enable",
    "/two-factor/disable",
    "/two-factor/verify-totp",
    "/two-factor/verify-backup-code",
    "/two-factor/generate-backup-codes",
    "/two-factor/send-otp",
    "/two-factor/verify-otp",
    "/two-factor/get-totp-uri",
  ],

  // Whatever raw endpoints remain are throttled by the library's own
  // limiter (production only; in-memory, which is correct for the
  // single-process VPS deployment).
  rateLimit: {
    window: 60,
    max: 60,
  },

  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-in/email") return;
      const email =
        typeof ctx.body?.email === "string" ? (ctx.body.email as string) : null;
      if (!email) return;
      const subjectHash = subjectHashFor(email);
      const open = await openSecondFactorChallenges(subjectHash);
      if (open >= SECOND_FACTOR_MAX_OPEN) {
        await recordSecurityEventFromRequest(hookRequest(ctx), {
          kind: "auth.2fa.locked",
          path: "/sign-in",
          subjectHash,
          meta: { openChallenges: open },
        });
        throw new APIError("TOO_MANY_REQUESTS", {
          message: "Too many attempts. Please wait and try again.",
        });
      }
    }),
    after: createAuthMiddleware(async (ctx) => {
      const path = ctx.path ?? "";
      const isSignIn = path === "/sign-in/email";
      const isSecondFactor =
        path === "/two-factor/verify-totp" ||
        path === "/two-factor/verify-backup-code";
      if (!isSignIn && !isSecondFactor) return;

      const returned = ctx.context.returned as unknown;
      const failed = isAPIError(returned);
      const req = hookRequest(ctx);
      const email =
        isSignIn && typeof ctx.body?.email === "string"
          ? (ctx.body.email as string)
          : null;

      if (failed) {
        const code =
          (returned as { body?: { code?: string } }).body?.code ?? "unknown";
        // The lock's own refusal is already recorded by the before-hook.
        if (isSignIn && (returned as { status?: string }).status === "TOO_MANY_REQUESTS") {
          return;
        }
        await recordSecurityEventFromRequest(req, {
          kind: isSignIn ? "auth.signin.failed" : "auth.2fa.failed",
          path: isSignIn ? "/sign-in" : "/verify-2fa",
          subjectHash: email ? subjectHashFor(email) : null,
          meta: { code },
        });
        return;
      }

      const signedIn = ctx.context.newSession?.user as
        | { id: string; email: string; role?: string; twoFactorEnabled?: boolean }
        | undefined;

      // Password accepted for an account with a second factor. The
      // two-factor plugin swaps this response for its "now enter your
      // code" redirect AFTER this hook has run, so the redirect flag is
      // not visible here; the account's own two-factor state is. (The
      // response-shape check is kept for a library version that orders
      // the hooks the other way round.)
      const awaitingSecondFactor =
        isSignIn &&
        (Boolean(signedIn?.twoFactorEnabled) ||
          (returned !== null &&
            typeof returned === "object" &&
            Boolean((returned as { twoFactorRedirect?: boolean }).twoFactorRedirect)));
      if (awaitingSecondFactor) {
        const who = signedIn?.email ?? email;
        if (who) {
          await recordSecurityEventFromRequest(req, {
            kind: "auth.2fa.challenge",
            path: "/sign-in",
            subjectHash: subjectHashFor(who),
          });
        }
        return;
      }

      if (!signedIn) return;
      if (isSecondFactor) {
        await clearSecondFactorChallenges(subjectHashFor(signedIn.email));
      }
      if (signedIn.role === "admin") {
        await recordSecurityEventFromRequest(req, {
          kind: "auth.admin.signin",
          path: isSignIn ? "/sign-in" : "/verify-2fa",
          actorUserId: signedIn.id,
          meta: { secondFactor: isSecondFactor },
        });
      }
    }),
  },

  advanced: {
    // Client address for the library's limiter and the session rows.
    // One shared decision (lib/rate-limit/ip-headers.ts) so the app's
    // limiter and the library never disagree about who is calling.
    ipAddress: {
      ipAddressHeaders: configuredIpHeaders(),
    },
    // Use Better Auth's default cookie name (`better-auth.session_token`).
    // A custom `cookiePrefix` requires every code path that reads cookies
    // (proxy/middleware, getSessionCookie, etc.) to know about it  easier
    // to silently break than to keep working. Defaults are fine.
    useSecureCookies: process.env.NODE_ENV === "production",
  },

  /**
   * REQUIRED for Next.js Server Actions.
   *
   * Without this plugin, calling `auth.api.signInEmail()` /
   * `signUpEmail()` etc. from a Server Action returns success but the
   * Set-Cookie header is dropped  the session cookie never reaches the
   * browser. Sign-in appears to work, but every subsequent request is
   * unauthenticated, causing the proxy to bounce the user back to /sign-in
   * in an infinite loop.
   *
   * Quoting the Better Auth docs:
   *   "When you call a function that needs to set cookies, like
   *    signInEmail or signUpEmail in a server action, cookies won't
   *    be set. This is because server actions need to use the cookies
   *    helper from Next.js to set cookies."
   *
   * **Must be the last plugin in the array** per the same docs.
   */
  plugins: [
    // Phase 7 (Task 7.2)  TOTP + backup codes. Forced enrollment for
    // employer + admin sessions runs at the DAL layer; this plugin
    // just provides the endpoints (/two-factor/enable, /verify-totp,
    // /verify-backup-code, /generate-backup-codes, /disable).
    //
    // Sign-in flow: when 2FA is enabled, signInEmail returns
    // `{ twoFactorRedirect: true }` instead of a session. Our signIn
    // Server Action handles that branch by sending the user to
    // /verify-2fa where the verifyTOTP / verifyBackupCode endpoints
    // finish the handshake and mint the session.
    twoFactor({
      issuer: "Sebenza",
      skipVerificationOnEnable: false,
    }),
    nextCookies(),
  ],
});

export type Auth = typeof auth;

// ─── Email templates ─────────────────────────────────────────────────────────

function shell(body: string): string {
  return `<!DOCTYPE html>
<html lang="en">
  <body style="margin:0;padding:0;background:#fbf8f0;font-family:'Hanken Grotesk',system-ui,-apple-system,sans-serif;color:#14110d;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#fbf8f0;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="background:#ffffff;border:1px solid #e4ded4;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="height:3px;background:linear-gradient(to right,#006b3c 50%,#f5a623 50%,#f5a623 83%,#de3831 83%);"></td>
            </tr>
            <tr>
              <td style="padding:32px 32px 8px;">
                <img src="${(process.env.BETTER_AUTH_URL ?? "http://localhost:3000").replace(/\/$/, "")}/sebenza-logo.svg" alt="Sebenza" width="170" height="35" style="display:block;border:0;outline:none;text-decoration:none;height:35px;width:170px;" />
              </td>
            </tr>
            <tr>
              <td style="padding:0 32px 32px;">${body}</td>
            </tr>
            <tr>
              <td style="padding:24px 32px;background:#f3efe7;color:#5a5249;font-size:12px;line-height:1.5;">
                South African talent. Visible. In real time.<br/>
                <a href="#" style="color:#5a5249;text-decoration:underline;">Privacy &amp; POPIA</a>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function verifyEmailTemplate({
  name,
  url,
}: {
  name: string;
  url: string;
}): string {
  return shell(`
    <p style="font-size:11px;letter-spacing:.24em;text-transform:uppercase;color:#003d1f;margin:16px 0 8px;">Verify your email</p>
    <h1 style="font-family:'Fraunces',Georgia,serif;font-size:32px;line-height:1.1;margin:0 0 16px;color:#14110d;">
      One tap to confirm, ${escapeHtml(name)}.
    </h1>
    <p style="font-size:16px;line-height:1.6;margin:0 0 24px;color:#14110d;">
      Tap the button below to verify your email and activate your Sebenza account.
      The link is good for 24 hours.
    </p>
    <p style="margin:0 0 24px;">
      <a href="${url}" style="display:inline-block;background:#14110d;color:#fbf8f0;text-decoration:none;padding:14px 24px;border-radius:9999px;font-weight:500;">Verify email</a>
    </p>
    <p style="font-size:13px;line-height:1.6;color:#5a5249;margin:0;">
      If the button doesn't work, paste this link into your browser:<br/>
      <span style="word-break:break-all;color:#006b3c;">${url}</span>
    </p>
    <p style="font-size:12px;line-height:1.6;color:#5a5249;margin:24px 0 0;font-style:italic;">
      Didn't sign up for Sebenza? You can ignore this email, no account will be created.
    </p>
  `);
}

function resetPasswordEmail({
  name,
  url,
}: {
  name: string;
  url: string;
}): string {
  return shell(`
    <p style="font-size:11px;letter-spacing:.24em;text-transform:uppercase;color:#003d1f;margin:16px 0 8px;">Reset your password</p>
    <h1 style="font-family:'Fraunces',Georgia,serif;font-size:32px;line-height:1.1;margin:0 0 16px;color:#14110d;">
      Pick a new password, ${escapeHtml(name)}.
    </h1>
    <p style="font-size:16px;line-height:1.6;margin:0 0 24px;color:#14110d;">
      Tap the button below to set a new password for your Sebenza account.
      For your safety the link is only good for one hour.
    </p>
    <p style="margin:0 0 24px;">
      <a href="${url}" style="display:inline-block;background:#14110d;color:#fbf8f0;text-decoration:none;padding:14px 24px;border-radius:9999px;font-weight:500;">Set a new password</a>
    </p>
    <p style="font-size:13px;line-height:1.6;color:#5a5249;margin:0;">
      If the button doesn't work, paste this link into your browser:<br/>
      <span style="word-break:break-all;color:#006b3c;">${url}</span>
    </p>
    <p style="font-size:12px;line-height:1.6;color:#5a5249;margin:24px 0 0;font-style:italic;">
      Didn't request this? You can safely ignore the email, your current password still works.
    </p>
  `);
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
