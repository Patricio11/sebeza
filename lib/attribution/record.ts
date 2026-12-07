import "server-only";

import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { sanitizeSource } from "./source";

/**
 * Store where a brand-new account came from. Never throws: a sign-up
 * must not fail because its source could not be written.
 */
export async function recordSignupSource(
  userId: string,
  input: unknown,
): Promise<void> {
  const source = sanitizeSource(input);
  if (!source) return;
  try {
    await getDb()
      .insert(schema.signupSources)
      .values({ userId, ...source })
      .onConflictDoNothing();
  } catch (err) {
    console.error("[signup-source] could not record:", err);
  }
}
