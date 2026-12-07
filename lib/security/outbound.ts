/**
 * 2026-12-07 (security audit, C6): one answer to "may the server call
 * this address?" for every endpoint an ADMINISTRATOR can type in (LLM
 * provider URL, S3-compatible storage endpoint, SMTP host).
 *
 * Why: on Vercel the server has nothing private next to it. On the VPS
 * it sits beside Postgres on 127.0.0.1 and the host's metadata service.
 * A stolen admin session could set "the LLM endpoint" to an internal
 * address and use the Test button to read or poke it (server-side
 * request forgery). So private, loopback and link-local destinations
 * are refused unless the OPERATOR opts in with an environment variable,
 * which an admin session cannot change:
 *
 *   SEBENZA_ALLOW_PRIVATE_OUTBOUND=1   (for a self-hosted model or a
 *                                       MinIO on the same private network)
 *
 * NOT a "use server" module: helpers, never endpoints.
 */

import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

export function privateOutboundAllowed(): boolean {
  return process.env.SEBENZA_ALLOW_PRIVATE_OUTBOUND === "1";
}

const BLOCKED_NAME = /(^|\.)(localhost|local|internal|localdomain|home\.arpa)$/i;

function v4Private(ip: string): boolean {
  const p = ip.split(".").map((n) => Number(n));
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true; // not a clean dotted quad: refuse
  }
  const [a, b] = p as [number, number, number, number];
  return (
    a === 0 || // "this network"
    a === 10 ||
    a === 127 || // loopback
    (a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT
    (a === 169 && b === 254) || // link-local, cloud metadata
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) || // protocol assignments
    (a === 198 && (b === 18 || b === 19)) || // benchmarking
    a >= 224 // multicast and reserved
  );
}

function v6Private(ip: string): boolean {
  const s = ip.toLowerCase().replace(/^\[|\]$/g, "").split("%")[0] ?? "";
  if (s === "::" || s === "::1") return true;
  // IPv4 carried inside IPv6 (::ffff:10.0.0.1 or ::ffff:a00:1).
  const mapped = s.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return v4Private(mapped[1]!);
  if (s.startsWith("::ffff:")) return true;
  if (/^f[cd]/.test(s)) return true; // unique local fc00::/7
  if (/^fe[89ab]/.test(s)) return true; // link-local fe80::/10
  if (s.startsWith("64:ff9b:")) return true; // NAT64
  return false;
}

/** True when the literal address is loopback, private or link-local. */
export function isPrivateAddress(ip: string): boolean {
  const bare = ip.replace(/^\[|\]$/g, "");
  const kind = isIP(bare.split("%")[0] ?? "");
  if (kind === 4) return v4Private(bare);
  if (kind === 6) return v6Private(bare);
  return true;
}

const REFUSED =
  "That address is on a private or internal network, which the server will not call. Use a public address, or ask the server operator to allow private destinations.";

/**
 * Checks that need no network: the name itself, and literal addresses.
 * Returns a message when the host must be refused, otherwise null.
 */
export function outboundHostBlockReason(hostRaw: string): string | null {
  if (privateOutboundAllowed()) return null;
  const host = hostRaw.trim().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!host) return "Enter a host name.";
  if (isIP(host)) return isPrivateAddress(host) ? REFUSED : null;
  // Decimal, hex or octal spellings of an address (2130706433, 0x7f.1):
  // the URL parser normalises most, refuse whatever is left.
  if (/^[0-9.x]+$/i.test(host)) return REFUSED;
  if (BLOCKED_NAME.test(host) || !host.includes(".")) return REFUSED;
  return null;
}

/** As above for a full URL. Also requires http(s), and https by default. */
export function outboundUrlBlockReason(urlRaw: string): string | null {
  let url: URL;
  try {
    url = new URL(urlRaw.trim());
  } catch {
    return "Enter a full URL, starting with https://.";
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return "The URL must start with https://.";
  }
  if (url.username || url.password) {
    return "Do not put a user name or password in the URL.";
  }
  if (privateOutboundAllowed()) return null;
  if (url.protocol === "http:") {
    return "The URL must start with https://, so the key is not sent in the clear.";
  }
  return outboundHostBlockReason(url.hostname);
}

/**
 * Full check including DNS: a public-looking name that resolves to an
 * internal address is refused too. Fails CLOSED when the name does not
 * resolve.
 */
export async function checkOutboundHost(hostRaw: string): Promise<string | null> {
  const quick = outboundHostBlockReason(hostRaw);
  if (quick) return quick;
  if (privateOutboundAllowed()) return null;
  const host = hostRaw.trim().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (isIP(host)) return null;
  try {
    const found = await lookup(host, { all: true });
    if (found.length === 0) return "That host name does not resolve.";
    return found.some((a) => isPrivateAddress(a.address)) ? REFUSED : null;
  } catch {
    return "That host name does not resolve.";
  }
}

export async function checkOutboundUrl(urlRaw: string): Promise<string | null> {
  const quick = outboundUrlBlockReason(urlRaw);
  if (quick) return quick;
  return checkOutboundHost(new URL(urlRaw.trim()).hostname);
}

/** Throwing form, for the moment just before a request is made. */
export async function assertOutboundUrl(urlRaw: string): Promise<void> {
  const reason = await checkOutboundUrl(urlRaw);
  if (reason) throw new Error(`Blocked outbound request: ${reason}`);
}

export async function assertOutboundHost(hostRaw: string): Promise<void> {
  const reason = await checkOutboundHost(hostRaw);
  if (reason) throw new Error(`Blocked outbound request: ${reason}`);
}
