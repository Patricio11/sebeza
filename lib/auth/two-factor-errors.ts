/**
 * Sorts a failed second-factor check into what the PERSON did versus what
 * broke on the SERVER. Pure; NOT a "use server" module.
 *
 * Why it exists (2026-12-18): the admin could not sign in for days. Every
 * code was answered "That code didn't match", but the code was never
 * compared: Better Auth threw while decrypting the stored authenticator
 * secret (the auth secret on the host no longer matched the one it was
 * encrypted with). The catch-all hid that, and every honest retry burned
 * the rate-limit budget until "Too many attempts".
 *
 * Every refusal still counts against the guessing budget except `server`:
 * retrying a fault on our side is not guessing. The detail of a `server`
 * failure goes to /admin/security, never to the person signing in.
 */

export type SecondFactorFailure =
  /** A wrong code or backup code. The after-hook in lib/auth/server.ts records it. */
  | { kind: "wrong-code"; code: string }
  /** The pending sign-in step is gone or used up: sign in with the password again. */
  | { kind: "expired"; code: string }
  /** Too many wrong codes on this account; Better Auth's own lock. */
  | { kind: "locked"; code: string }
  /** Anything else: a fault on our side. `reason` is for administrators only. */
  | { kind: "server"; reason: string };

const WRONG = new Set(["INVALID_CODE", "INVALID_BACKUP_CODE"]);
const EXPIRED = new Set([
  "INVALID_TWO_FACTOR_COOKIE",
  "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE",
]);
const LOCKED = new Set(["ACCOUNT_TEMPORARILY_LOCKED"]);

const REASON_MAX = 160;

function apiErrorParts(e: unknown): { status: string; code: string | null } | null {
  if (typeof e !== "object" || e === null) return null;
  const err = e as { name?: unknown; status?: unknown; body?: { code?: unknown } };
  if (err.name !== "APIError") return null;
  const code = typeof err.body?.code === "string" ? err.body.code : null;
  return { status: String(err.status ?? "unknown"), code };
}

export function classifySecondFactorError(e: unknown): SecondFactorFailure {
  const api = apiErrorParts(e);
  if (api?.code) {
    if (WRONG.has(api.code)) return { kind: "wrong-code", code: api.code };
    if (EXPIRED.has(api.code)) return { kind: "expired", code: api.code };
    if (LOCKED.has(api.code)) return { kind: "locked", code: api.code };
  }
  const reason = api
    ? `APIError ${api.status}${api.code ? ` ${api.code}` : ""}`
    : e instanceof Error
      ? `${e.name}: ${e.message}`
      : `Non-error thrown: ${String(e)}`;
  return { kind: "server", reason: reason.replace(/\s+/g, " ").slice(0, REASON_MAX) };
}

/** What the person signing in is told. Never includes the server reason. */
export function secondFactorFailureMessage(
  failure: SecondFactorFailure,
  factor: "totp" | "backup",
): string {
  switch (failure.kind) {
    case "wrong-code":
      return factor === "totp"
        ? "That code didn't match. Try the next one your app shows."
        : "Backup code didn't match. Try again or contact support.";
    case "expired":
      return "This sign-in step has expired. Go back and sign in with your password again.";
    case "locked":
      return "Too many wrong codes for this account. Wait 15 minutes, then try again.";
    case "server":
      return "We couldn't check your code just now. This is a problem on our side, not your code. Try again in a few minutes, or contact support.";
  }
}
