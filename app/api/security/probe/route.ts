/**
 * Where proxy.ts sends scanner probes (see lib/security/probe-paths.ts).
 *
 * Records the source on /admin/security and answers with a bare 404.
 * Reachable directly too, which is harmless: a direct call carries no
 * probe header and is answered 404 without a write, and one that forges
 * the header only reports its own address as a scanner.
 */

import { isProbePath, PROBE_PATH_HEADER } from "@/lib/security/probe-paths";
import { recordSecurityEventFromRequest } from "@/lib/security/events";

async function handle(request: Request): Promise<Response> {
  const original = request.headers.get(PROBE_PATH_HEADER);
  if (original && isProbePath(original)) {
    await recordSecurityEventFromRequest(request, {
      kind: "probe.scanner",
      path: original,
      meta: { method: request.method },
    });
  }
  return new Response("Not found", {
    status: 404,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export const GET = handle;
export const POST = handle;
export const HEAD = handle;
export const PUT = handle;
export const DELETE = handle;
