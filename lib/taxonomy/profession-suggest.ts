import "server-only";

/**
 * One place that turns typed profession parts into admin-queue rows.
 * Used by sign-up (no session yet, so it cannot go through the
 * `submitTaxonomySuggestion` Server Action) and by the profile editor.
 *
 * Per part: skip when already canonical (DB label match, so promoted
 * professions count), skip when this user already has a pending row
 * with the same text (autosave re-submits), otherwise insert + audit +
 * notify admins. Failures are logged and swallowed by the callers: the
 * profile write is the primary act, the suggestion is auxiliary.
 */

import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { logAccess } from "@/lib/audit";
import { notifyAllAdmins } from "@/lib/notifications/server";
import { loadProfessionResolver } from "@/lib/taxonomy/aliases";
import { isPlaceholderProfession } from "@/lib/taxonomy/profession-normalize";

type Db = ReturnType<typeof getDb>;

export async function recordProfessionSuggestions(opts: {
  db: Db;
  userId: string;
  parts: readonly string[];
  via: "signup" | "profile-editor" | "admin-split";
  /**
   * `parts` is everything this user's profile carries right now. When
   * true, their OTHER pending profession rows are closed as superseded:
   * autosave captures half-typed text ("Re" on the way to "Registration
   * Officer"), and a seeker who changes their mind should not leave a
   * dead row for the admin to puzzle over.
   */
  supersedeOthers?: boolean;
}): Promise<string[]> {
  const { db, userId, via } = opts;
  const ids: string[] = [];
  const { resolver } = await loadProfessionResolver(db);
  const current = new Set<string>();
  for (const raw of opts.parts) {
    const text = raw.trim().replace(/\s+/g, " ");
    if (text.length < 2) continue;
    current.add(text.toLowerCase());
    // "N/A" and "None" are not professions; never queue them.
    if (isPlaceholderProfession(text)) continue;
    // Canonical already, by label or by a recorded alias.
    if (resolver.resolve(text)) continue;

    const dupe = await db
      .select({ id: schema.taxonomySuggestions.id })
      .from(schema.taxonomySuggestions)
      .where(
        and(
          eq(schema.taxonomySuggestions.submittedByUserId, userId),
          eq(schema.taxonomySuggestions.kind, "profession"),
          eq(schema.taxonomySuggestions.state, "pending"),
          sql`lower(${schema.taxonomySuggestions.customText}) = lower(${text})`,
        ),
      )
      .limit(1);
    if (dupe[0]) {
      ids.push(dupe[0].id);
      continue;
    }

    const suggestionId = `tx_${randomUUID()}`;
    await db.insert(schema.taxonomySuggestions).values({
      id: suggestionId,
      kind: "profession",
      customText: text,
      submittedByUserId: userId,
    });
    await logAccess({
      kind: "taxonomy.suggestion.submit",
      actor: userId,
      subject: suggestionId,
      meta: { kind: "profession", customText: text, via },
    });
    await notifyAllAdmins({
      kind: "taxonomy.suggestion.received",
      title: `New profession suggestion: ${text}`,
      body:
        via === "signup"
          ? `A new user picked "Other" + entered "${text}". Review on /admin/taxonomy.`
          : via === "profile-editor"
            ? `A seeker picked "Other" on their profile + entered "${text}". Review at /admin/taxonomy.`
            : `Split from a joined suggestion: "${text}". Review at /admin/taxonomy.`,
      link: "/admin/taxonomy",
      dedupeKey: `profession::${text.toLowerCase()}`,
      meta: { suggestionId, kind: "profession", customText: text },
    });
    ids.push(suggestionId);
  }

  if (opts.supersedeOthers) {
    const pending = await db
      .select({
        id: schema.taxonomySuggestions.id,
        customText: schema.taxonomySuggestions.customText,
      })
      .from(schema.taxonomySuggestions)
      .where(
        and(
          eq(schema.taxonomySuggestions.submittedByUserId, userId),
          eq(schema.taxonomySuggestions.kind, "profession"),
          eq(schema.taxonomySuggestions.state, "pending"),
        ),
      );
    for (const row of pending) {
      if (current.has(row.customText.toLowerCase())) continue;
      await db
        .update(schema.taxonomySuggestions)
        .set({
          state: "rejected",
          resolvedAt: new Date(),
          adminNote: "Superseded: the seeker changed their profession before review.",
        })
        .where(eq(schema.taxonomySuggestions.id, row.id));
    }
  }
  return ids;
}
