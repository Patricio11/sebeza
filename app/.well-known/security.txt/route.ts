/**
 * 2026-12-07 (security audit, C12): /.well-known/security.txt (RFC 9116).
 *
 * Tells a security researcher who found a problem where to report it,
 * instead of leaving them to guess or to publish it. `Expires` is
 * required by the standard; it is computed at request time so the file
 * never goes stale.
 */

import { SITE_URL, SUPPORT_EMAIL } from "@/lib/seo";

export const dynamic = "force-dynamic";

export function GET(): Response {
  const expires = new Date(Date.now() + 180 * 24 * 60 * 60 * 1000);
  expires.setUTCHours(0, 0, 0, 0);
  const body = [
    `Contact: mailto:${SUPPORT_EMAIL}`,
    `Expires: ${expires.toISOString()}`,
    "Preferred-Languages: en",
    `Canonical: ${SITE_URL}/.well-known/security.txt`,
    "",
    "# Found a security problem on Sebenza? Email us with the steps to",
    "# reproduce it. Please do not access, change or share other people's",
    "# data while testing, and give us reasonable time to fix it before",
    "# publishing. We read every report.",
    "",
  ].join("\n");
  return new Response(body, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "public, max-age=86400",
    },
  });
}
