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

/**
 * Built-in "also known as" names, keyed by profession slug, so everyday
 * wordings work from day one without an admin merging each one first.
 * Only TRUE equivalents: the same job under another name ("Waiter" is
 * "Waitstaff"). A related but different job never belongs here ("Diesel
 * Mechanic" is not "Mechanic"). Labels and admin-recorded aliases
 * (professions.aliases) take priority over these.
 */
export const CURATED_PROFESSION_ALIASES: Record<string, string[]> = {
  "admin-clerk": [
    "Admin clerk", "Administrator", "Admin", "Administration clerk",
    "Office administrator", "Office admin", "Admin assistant",
    "Administrative assistant",
  ],
  "hr-practitioner": [
    "HR", "Human resources", "HR officer", "Human resources officer",
    "Human resources practitioner",
  ],
  "help-desk": [
    "IT support", "Help desk", "IT technician", "IT support technician",
    "Desktop support",
  ],
  "software-developer": [
    "Developer", "Software engineer", "Programmer", "Web developer",
    "Full stack developer",
  ],
  "call-centre-agent": [
    "Call center agent", "Call centre", "Call center",
    "Contact centre agent", "Call centre consultant",
  ],
  waitstaff: ["Waiter", "Waitress", "Waitron"],
  "security-officer": ["Security guard", "Security", "Guard"],
  "retail-assistant": [
    "Shop assistant", "Sales assistant", "Store assistant", "Shop attendant",
  ],
  cashier: ["Till operator"],
  cleaner: ["Cleaning", "Office cleaner"],
  "domestic-worker": ["Domestic", "Maid", "Domestic helper"],
  housekeeping: ["Room attendant", "Hotel housekeeper"],
  "truck-driver": ["Truck driver", "Long haul driver", "Code 14 driver"],
  "delivery-driver": ["Courier driver"],
  "warehouse-picker": [
    "Picker", "Packer", "Picker packer", "Warehouse assistant",
    "Warehouse worker",
  ],
  "ecd-practitioner": [
    "Early childhood development practitioner", "ECD teacher",
    "Creche teacher", "Preschool teacher",
  ],
  "personal-assistant": ["PA", "Executive assistant"],
  mechanic: ["Motor mechanic", "Auto mechanic"],
  hairstylist: ["Hairdresser", "Hair stylist"],
  caregiver: ["Care giver", "Carer", "Care worker", "Home based carer"],
  cook: ["Cooking"],
  gardener: ["Gardening", "Garden worker"],
  "sales-representative": ["Sales rep", "Sales consultant", "Sales agent"],
  "estate-agent": ["Property practitioner", "Real estate agent"],
  accountant: ["Accounting"],
  bookkeeper: ["Bookkeeping"],
  teacher: ["Educator"],
  "forklift-operator": ["Forklift driver"],
  "fridge-technician": ["Refrigeration technician"],
  "aircon-technician": ["Air conditioning technician", "HVAC technician"],
  "ux-ui-designer": ["UX designer", "UI designer", "UI/UX designer"],
  "graphic-designer": ["Graphic design"],
  "farm-worker": ["Farm labourer", "Farmworker"],
};

export class ProfessionResolver {
  constructor(
    private readonly byVariant: Map<string, string>,
    private readonly keysByLabel: Map<string, string[]>,
  ) {}

  /** The canonical label this text means, or null when it is new. */
  resolve(text: string): string | null {
    const n = normalizeSkillText(text);
    if (n.length < 2) return null;
    return this.byVariant.get(n) ?? null;
  }

  /**
   * Every normalised wording that means the same profession as `text`:
   * its label plus all aliases. Search and the vacancy match compare a
   * profile's stored text against this set, so a seeker is found even
   * when their wording was never tidied up. Unknown text matches only
   * itself (normalised).
   */
  matchKeys(text: string): string[] {
    const label = this.resolve(text);
    const n = normalizeSkillText(text);
    if (!label) return n.length >= 2 ? [n] : [];
    return this.keysByLabel.get(label) ?? [n];
  }
}

/**
 * Labels win over aliases, and admin aliases win over the built-in
 * ones: an alias that collides with another profession's own label
 * never steals it.
 */
export function buildProfessionResolver(
  rows: readonly ProfessionLike[],
): ProfessionResolver {
  const byVariant = new Map<string, string>();
  const keysByLabel = new Map<string, string[]>();
  const claim = (raw: string, label: string) => {
    const n = normalizeSkillText(raw);
    if (n.length < 2) return;
    if (!byVariant.has(n)) byVariant.set(n, label);
    if (byVariant.get(n) === label) {
      const keys = keysByLabel.get(label) ?? [];
      if (!keys.includes(n)) keys.push(n);
      keysByLabel.set(label, keys);
    }
  };
  for (const r of rows) claim(r.label, r.label);
  for (const r of rows) for (const a of r.aliases ?? []) claim(a, r.label);
  for (const r of rows) {
    if (!r.slug) continue;
    for (const a of CURATED_PROFESSION_ALIASES[r.slug] ?? []) claim(a, r.label);
  }
  return new ProfessionResolver(byVariant, keysByLabel);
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
