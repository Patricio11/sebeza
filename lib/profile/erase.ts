"use server";

/**
 * Phase 8  Self-service POPIA §24 right to deletion.
 *
 * Mirrors the admin `eraseUser` flow: soft-delete via
 * `app_user.deleted_at`. The Phase 8 hard-delete cron sweeps the row
 * after the 30-day grace window. We sign the user out immediately so
 * the dashboard can't be visited again with a stale cookie.
 */

import { z } from "zod";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { headers as nextHeaders } from "next/headers";
import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { auth } from "@/lib/auth/server";
import { getSessionUser } from "@/lib/auth/dal";
import { logAccess } from "@/lib/audit";
import { enforce, peek } from "@/lib/rate-limit";

export type ActionResult<T extends object = object> =
  | ({ ok: true } & T)
  | { ok: false; message: string; code?: "wrong_password" | "too_many" };

function ok<T extends object>(extra?: T): { ok: true } & T {
  return { ok: true, ...(extra ?? ({} as T)) };
}
function fail(message: string): { ok: false; message: string } {
  return { ok: false, message };
}

const eraseSchema = z.object({
  /** Free text the seeker types to confirm. Must equal "ERASE" exactly. */
  confirm: z.string(),
  /** 2026-12-07 (security audit, C9): the account password, re-entered.
   *  Without it, anyone holding an unlocked phone could erase the
   *  account with one typed word. */
  password: z.string().min(1).max(200),
});

export async function eraseMyAccount(
  input: z.infer<typeof eraseSchema>,
): Promise<ActionResult> {
  const session = await getSessionUser();
  if (!session) return fail("Not signed in.");
  const parsed = eraseSchema.safeParse(input);
  if (!parsed.success) return fail("Confirmation required.");
  if (parsed.data.confirm !== "ERASE") {
    return fail("Type ERASE in capital letters to confirm.");
  }

  // Re-authenticate. Failures are counted per account so the form
  // cannot be used to guess the password of a signed-in session.
  const budgetKey = `reauth:${session.id}`;
  if (!(await peek("signin", budgetKey)).ok) {
    return {
      ok: false,
      code: "too_many",
      message: "Too many wrong passwords. Wait a few minutes and try again.",
    };
  }
  let passwordOk = false;
  try {
    const res = await auth.api.verifyPassword({
      body: { password: parsed.data.password },
      headers: await nextHeaders(),
    });
    passwordOk = res?.status === true;
  } catch {
    passwordOk = false;
  }
  if (!passwordOk) {
    await enforce("signin", budgetKey);
    return {
      ok: false,
      code: "wrong_password",
      message: "That password is not correct.",
    };
  }

  const db = getDb();
  await db
    .update(schema.appUser)
    .set({ deletedAt: new Date() })
    .where(eq(schema.appUser.id, session.id));

  // Phase 32.2.1 (security remediation)  end EVERY session, not just
  // this device's. The `auth.api.signOut` below clears the current
  // browser's cookie; without this delete, the same account stayed
  // signed in on every OTHER device the user had used, for up to 30
  // days after they asked to be erased.
  await db
    .delete(schema.session)
    .where(eq(schema.session.userId, session.id));

  await logAccess({
    kind: "account.self_erase",
    actor: session.id,
    subject: session.id,
    meta: { graceDays: 30 },
  });

  // Sign out immediately so the cookie doesn't keep a path open.
  try {
    const h = await nextHeaders();
    await auth.api.signOut({ headers: h });
  } catch {
    // Ignore  the user is soft-deleted regardless.
  }

  redirect("/");
  // Unreachable, but keeps the function signature honest.
  return ok();
}
