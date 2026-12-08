/**
 * 2026-12-08: catch a mistyped email domain before it costs an account.
 *
 * A seeker who types "gmail.co" never receives the confirmation link and
 * is locked out for good, and the link itself goes to whoever owns the
 * look-alike domain. This module answers one question: "is this address
 * almost certainly a slip, and what did they mean?"
 *
 * Deliberately an explicit list, not fuzzy matching. Real providers sit
 * one letter away from each other (ymail.com, mail.com, gmx.com), so a
 * distance check would "correct" valid addresses. Every entry here is a
 * domain that is not a mailbox provider people sign up with.
 *
 * Pure: used by the sign-up forms (hint), the reminder job (skip) and the
 * admin directory (flag).
 */

const DOMAIN_FIXES: Record<string, string> = {
  // Gmail
  "gmail.co": "gmail.com",
  "gmail.con": "gmail.com",
  "gmail.cm": "gmail.com",
  "gmail.om": "gmail.com",
  "gmail.cim": "gmail.com",
  "gmail.vom": "gmail.com",
  "gmail.xom": "gmail.com",
  "gmail.comm": "gmail.com",
  "gmail.coma": "gmail.com",
  "gmail.co.za": "gmail.com",
  "gmai.com": "gmail.com",
  "gmial.com": "gmail.com",
  "gmal.com": "gmail.com",
  "gmil.com": "gmail.com",
  "gmaill.com": "gmail.com",
  "gmaul.com": "gmail.com",
  "gamil.com": "gmail.com",
  "gnail.com": "gmail.com",
  "gmail.cpm": "gmail.com",
  "gmailcom": "gmail.com",
  "g.mail.com": "gmail.com",
  "googlemail.co": "googlemail.com",
  // Yahoo
  "yahoo.co": "yahoo.com",
  "yahoo.con": "yahoo.com",
  "yahoo.cm": "yahoo.com",
  "yaho.com": "yahoo.com",
  "yahooo.com": "yahoo.com",
  "yhaoo.com": "yahoo.com",
  "yahoo.coma": "yahoo.com",
  // Outlook / Hotmail / Live
  "outlook.co": "outlook.com",
  "outlook.con": "outlook.com",
  "outlok.com": "outlook.com",
  "outloook.com": "outlook.com",
  "outllok.com": "outlook.com",
  "hotmail.co": "hotmail.com",
  "hotmail.con": "hotmail.com",
  "hotmai.com": "hotmail.com",
  "hotmial.com": "hotmail.com",
  "hotmal.com": "hotmail.com",
  "hotnail.com": "hotmail.com",
  "live.con": "live.com",
  // iCloud
  "icloud.co": "icloud.com",
  "icloud.con": "icloud.com",
  "iclould.com": "icloud.com",
  "icoud.com": "icloud.com",
  // South African providers
  "webmail.co.sa": "webmail.co.za",
  "webmail.coza": "webmail.co.za",
  "mweb.co.sa": "mweb.co.za",
  "mweb.coza": "mweb.co.za",
  "vodamail.co.sa": "vodamail.co.za",
  "vodamail.coza": "vodamail.co.za",
  "telkomsa.nt": "telkomsa.net",
  "telkomsa.ne": "telkomsa.net",
};

/**
 * The corrected address when the domain is a known slip, otherwise null.
 * Never changes the part before the @.
 */
export function suggestEmailFix(email: string): string | null {
  const trimmed = email.trim();
  const at = trimmed.lastIndexOf("@");
  if (at < 1 || at === trimmed.length - 1) return null;
  const local = trimmed.slice(0, at);
  const domain = trimmed.slice(at + 1).toLowerCase().replace(/\.+$/, "");
  const fixed = DOMAIN_FIXES[domain];
  if (!fixed) return null;
  return `${local}@${fixed}`;
}

/** True when the address ends in a domain we know is a typing slip. */
export function looksMistyped(email: string): boolean {
  return suggestEmailFix(email) !== null;
}
