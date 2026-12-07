/**
 * The tagged link a seeker passes on (2026-12-07). The Rustenburg
 * burst of November 2026 was one person sharing a link in a group; this
 * makes that repeatable in every town and lets us see where it spreads.
 *
 * The tag names the CHANNEL and the sharer's TOWN, nothing else: no
 * user id, no handle, no name. Nobody can be identified from the link,
 * and the person who follows it is not linked to the person who sent it.
 */

export type ShareChannel = "whatsapp" | "copy";

/** Lowercase slug; anything that is not a plain town slug is dropped. */
function townTag(citySlug: string | null | undefined): string | null {
  const v = (citySlug ?? "").trim().toLowerCase();
  return /^[a-z0-9-]{1,60}$/.test(v) ? v : null;
}

export function shareSebenzaUrl(
  siteUrl: string,
  channel: ShareChannel,
  citySlug?: string | null,
): string {
  const params = new URLSearchParams({
    utm_source: channel === "whatsapp" ? "whatsapp" : "share-link",
    utm_medium: "share",
    utm_campaign: "seeker-invite",
  });
  const town = townTag(citySlug);
  if (town) params.set("utm_content", town);
  return `${siteUrl.replace(/\/+$/, "")}/?${params.toString()}`;
}

/** `https://wa.me/?text=...`: opens WhatsApp with the message ready to send. */
export function whatsappShareHref(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}
