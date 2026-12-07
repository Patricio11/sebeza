/**
 * Which request header carries the real client address.
 *
 * Any client can send `X-Forwarded-For` or `X-Real-IP` itself, so a
 * value is only worth trusting when the proxy in front of the app wrote
 * it. This module is the one place that decision is made; the rate
 * limiter, the security event log and Better Auth all read it.
 *
 * Resolution order:
 *   1. `SEBENZA_CLIENT_IP_HEADER`, when set: that single header and
 *      nothing else. Use it when a CDN sits in front of the proxy
 *      (for example `cf-connecting-ip`).
 *   2. `x-real-ip`: Vercel sets it, and the nginx config in
 *      docs/VPS_SECURITY_CHECKLIST.md sets it from the socket address,
 *      replacing whatever the client sent.
 *   3. `x-forwarded-for`, RIGHT-most entry: the one the nearest proxy
 *      appended. The left-most entry is whatever the client typed.
 *
 * Deliberately dependency-free (no `server-only`, no next/headers) so
 * proxy.ts and unit tests can import it.
 */

const IP_SHAPE = /^[0-9a-fA-F:.]{3,45}$/;

export function configuredIpHeaders(): string[] {
  const override = process.env.SEBENZA_CLIENT_IP_HEADER?.trim().toLowerCase();
  if (override) return [override];
  return ["x-real-ip", "x-forwarded-for"];
}

export function clientIpFromHeaders(
  headers: { get(name: string): string | null },
): string | null {
  for (const name of configuredIpHeaders()) {
    const value = headers.get(name);
    if (!value) continue;
    const parts = value
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    const candidate = parts[parts.length - 1];
    if (candidate && IP_SHAPE.test(candidate)) return candidate;
  }
  return null;
}
