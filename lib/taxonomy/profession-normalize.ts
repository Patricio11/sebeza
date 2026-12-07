/**
 * Profession text that means the same thing must land on the same label.
 *
 * Search and the vacancy match compare a seeker's stored profession with
 * the label an employer picked, so "admin clerk", "Admin Clerk." and an
 * admin-recorded alias such as "HR" all have to be stored as the one
 * canonical label, or the seeker is silently missed. This module is the
 * pure half: normalise (case, spaces and symbols ignored), resolve typed
 * text to a canonical label through labels + admin aliases, and spot
 * placeholder answers ("N/A", "None") that are not a profession at all.
 *
 * Pure. Callers supply the rows (label + aliases) from the DB.
 */

import { normalizeSkillText } from "@/lib/skills/normalize";

export interface ProfessionLike {
  slug?: string;
  label: string;
  aliases?: readonly string[] | null;
}

/** Answers people type when a required field does not apply to them.
 *  Compared after normalisation, so "N/A", "n.a." and "NA" are one. */
const PLACEHOLDERS = new Set(
  [
    "na",
    "none",
    "nil",
    "null",
    "no",
    "nope",
    "nothing",
    "unknown",
    "notapplicable",
    "notsure",
    "idontknow",
    "dontknow",
    "unemployed",
    "notworking",
    "noprofession",
    "nojob",
    "nowork",
    "other",
    "test",
    "x",
    "xx",
    "xxx",
  ],
);

/** True when the text is a non-answer rather than a line of work. Text
 *  with no letters or digits at all ("-", "...") counts too. */
export function isPlaceholderProfession(text: string): boolean {
  const n = normalizeSkillText(text);
  if (n.length === 0) return true;
  return PLACEHOLDERS.has(n);
}

export const PLACEHOLDER_PROFESSION_MESSAGE =
  'Tell us the work you do or want, for example "Cashier" or "General Worker". It is how employers find you.';

/** Split a comma or semicolon separated "also known as" field into
 *  clean, de-duplicated aliases. Used by the admin forms. */
export function parseAliasInput(raw: string, max = 12): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of raw.split(/[,;\n]+/)) {
    const s = part.trim().replace(/\s+/g, " ");
    const key = normalizeSkillText(s);
    if (s.length < 2 || s.length > 80 || key.length < 2) continue;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
    if (out.length >= max) break;
  }
  return out;
}

export class ProfessionResolver {
  constructor(private readonly byVariant: Map<string, string>) {}

  /** The canonical label this text means, or null when it is new. */
  resolve(text: string): string | null {
    const n = normalizeSkillText(text);
    if (n.length < 2) return null;
    return this.byVariant.get(n) ?? null;
  }
}

/**
 * Labels win over aliases: an alias that collides with another
 * profession's own label never steals it.
 */
export function buildProfessionResolver(
  rows: readonly ProfessionLike[],
): ProfessionResolver {
  const byVariant = new Map<string, string>();
  for (const r of rows) {
    const n = normalizeSkillText(r.label);
    if (n.length >= 2 && !byVariant.has(n)) byVariant.set(n, r.label);
  }
  for (const r of rows) {
    for (const a of r.aliases ?? []) {
      const n = normalizeSkillText(a);
      if (n.length >= 2 && !byVariant.has(n)) byVariant.set(n, r.label);
    }
  }
  return new ProfessionResolver(byVariant);
}

/**
 * A first guess at the separate roles inside one typed line, for the
 * admin's split editor: "Cashier and petrol attendant" -> two parts,
 * "Cooking,cleaning" -> two parts. Only a GUESS the admin edits before
 * confirming; never applied automatically, because "Health and Safety
 * Officer" is one profession.
 */
export function guessProfessionParts(text: string): string[] {
  const parts = text
    .split(/\s*(?:\||\/|,|;|&|\+|\band\b)\s*/i)
    .map((p) => p.trim().replace(/\s+/g, " "))
    .filter((p) => p.length >= 2)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1));
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of parts) {
    const key = p.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}
