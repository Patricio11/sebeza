/**
 * Sign-up source: where a new account came from (2026-12-07).
 *
 * The register grew lopsided (most seekers from one town) and nothing
 * could say why: a share in a group, a search engine, a post. This
 * records the FIRST touch of the visit that ended in a sign-up.
 *
 * Deliberately coarse, so it describes a channel and never a person:
 *   - the referring site's HOST only ("google.com"), never the full
 *     address (which can carry search terms or a personal page)
 *   - the campaign tags a link was shared with (utm_source / medium /
 *     campaign / content), trimmed to plain slugs
 *   - the first PATH viewed, without its query string
 *
 * Pure module: the browser capture, the sign-up actions and the tests
 * all share these rules.
 */

export const SOURCE_STORAGE_KEY = "sebenza_first_touch";

export interface SignupSource {
  referrerHost: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
  landingPath: string | null;
}

/** Lowercase slug, 60 chars at most; anything else is dropped. */
function tag(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return cleaned || null;
}

/** Host of a referrer URL, without "www."; null for our own site. */
export function referrerHostOf(
  referrer: string | null | undefined,
  ownHost?: string | null,
): string | null {
  if (!referrer) return null;
  let host: string;
  try {
    host = new URL(referrer).hostname.toLowerCase();
  } catch {
    // Android app referrers look like "android-app://com.google.android.gm".
    const app = /^android-app:\/\/([a-z0-9._-]+)/i.exec(referrer);
    if (!app) return null;
    host = app[1]!.toLowerCase();
  }
  host = host.replace(/^www\./, "");
  if (!/^[a-z0-9.-]{1,100}$/.test(host)) return null;
  if (ownHost && host === ownHost.toLowerCase().replace(/^www\./, "")) {
    return null;
  }
  return host;
}

function pathOnly(value: unknown): string | null {
  if (typeof value !== "string" || !value.startsWith("/")) return null;
  const path = value.split(/[?#]/)[0]!.slice(0, 120);
  return /^\/[A-Za-z0-9/_.-]*$/.test(path) ? path : null;
}

/** Re-apply every rule to untrusted input (the sign-up actions call this). */
export function sanitizeSource(input: unknown): SignupSource | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;
  const host =
    typeof raw.referrerHost === "string"
      ? raw.referrerHost.trim().toLowerCase().replace(/^www\./, "")
      : "";
  const source: SignupSource = {
    referrerHost: /^[a-z0-9.-]{1,100}$/.test(host) ? host : null,
    utmSource: tag(raw.utmSource),
    utmMedium: tag(raw.utmMedium),
    utmCampaign: tag(raw.utmCampaign),
    utmContent: tag(raw.utmContent),
    landingPath: pathOnly(raw.landingPath),
  };
  const empty =
    !source.referrerHost &&
    !source.utmSource &&
    !source.utmMedium &&
    !source.utmCampaign &&
    !source.utmContent;
  // A landing path alone says nothing about where someone came from.
  return empty && !source.landingPath ? null : source;
}

/** Build a first-touch record from what the browser knows on arrival. */
export function sourceFromVisit(visit: {
  referrer: string | null;
  search: string;
  pathname: string;
  ownHost: string;
}): SignupSource | null {
  const params = new URLSearchParams(visit.search);
  return sanitizeSource({
    referrerHost: referrerHostOf(visit.referrer, visit.ownHost),
    utmSource: params.get("utm_source"),
    utmMedium: params.get("utm_medium"),
    utmCampaign: params.get("utm_campaign"),
    utmContent: params.get("utm_content"),
    landingPath: visit.pathname,
  });
}

/**
 * One plain label for the admin table. A tagged link wins (we chose the
 * tag); otherwise the referring site, grouped into the channels a
 * founder thinks in.
 */
export function channelOf(source: Partial<SignupSource> | null): string {
  if (!source) return "Not recorded";
  if (source.utmSource) {
    const s = source.utmSource;
    if (s === "whatsapp") return "WhatsApp share";
    if (s === "facebook" || s === "fb") return "Facebook";
    if (s === "instagram" || s === "ig") return "Instagram";
    // 2026-12-09: the QR code on the printed town leaflet (/admin/outreach).
    if (s === "visit") return "In-person visit (leaflet)";
    return `Tagged link: ${s}`;
  }
  const host = source.referrerHost ?? "";
  if (!host) return "Direct or app (no referrer)";
  // Mail first: the Gmail app ("com.google.android.gm") and mail.google.com
  // would otherwise read as a Google search.
  if (host === "com.google.android.gm" || /^mail\./.test(host)) return "Email";
  if (/(^|\.)google\./.test(host) || host === "com.google.android.googlequicksearchbox")
    return "Google search";
  if (/(^|\.)bing\.com$/.test(host)) return "Bing search";
  if (/duckduckgo\.com$/.test(host)) return "DuckDuckGo search";
  if (/facebook\.com$|^fb\.|\.fb\.com$|com\.facebook/.test(host)) return "Facebook";
  if (/instagram\.com$|com\.instagram/.test(host)) return "Instagram";
  if (/whatsapp|^wa\.me$/.test(host)) return "WhatsApp";
  if (/linkedin\.com$/.test(host)) return "LinkedIn";
  if (/tiktok\.com$/.test(host)) return "TikTok";
  return host;
}
