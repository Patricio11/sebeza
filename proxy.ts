import { NextRequest, NextResponse } from "next/server";
import createIntlMiddleware from "next-intl/middleware";
import { getSessionCookie } from "better-auth/cookies";
import { routing } from "./i18n/routing";
import { isProbePath, PROBE_PATH_HEADER } from "./lib/security/probe-paths";

const intl = createIntlMiddleware(routing);

/**
 * Edge proxy  optimistic auth + next-intl.
 *
 * Per Better Auth's own guidance:
 *
 *   "getSessionCookie only checks for the existence of a session cookie;
 *    it does NOT validate it. THIS IS NOT SECURE!
 *    This is the recommended approach to optimistically redirect users."
 *
 * Per Next.js's own guidance:
 *
 *   "While Proxy can be useful for initial checks, it should not be your
 *    only line of defense in protecting your data."
 *
 * So the proxy here is **UX-only**:
 *  - If there's no session cookie at all → bounce to /sign-in fast at the
 *    Edge (saves a page-render round-trip for the obvious unauth case)
 *  - If there IS a cookie → let the request through; the page's
 *    `verifyRole()` / `verifyAdmin()` call in `lib/auth/dal.ts` does the
 *    authoritative validation against the database
 *
 * The page-level guard is the real security boundary. The proxy could be
 * removed entirely without compromising security  it's a UX nicety.
 */
function isProtected(pathname: string): boolean {
  // Strip the locale prefix if present (`/en/dashboard` → `/dashboard`).
  const withoutLocale = pathname.replace(/^\/(?:en|zu|xh|af)(?=\/|$)/, "");
  return (
    withoutLocale === "/dashboard" ||
    withoutLocale.startsWith("/dashboard/") ||
    withoutLocale === "/employer" ||
    withoutLocale.startsWith("/employer/") ||
    withoutLocale === "/admin" ||
    withoutLocale.startsWith("/admin/") ||
    // Phase 9  gov workspace
    withoutLocale === "/gov" ||
    withoutLocale.startsWith("/gov/")
  );
}

/**
 * Phase 9  Security headers applied to every response.
 *
 * Strict CSP that allows:
 *   - script-src 'self' (plus 'unsafe-inline' for Next's hydration
 *     bootstrap until we wire nonce-based CSP  documented below)
 *   - connect-src 'self' + Resend + the configured app URL
 *   - frame-ancestors 'none' (with X-Frame-Options as legacy fallback)
 *   - object-src 'none' (no Flash, no plugins)
 *   - base-uri 'self' (anti-injection)
 *
 * HSTS sticks at 2 years with includeSubDomains + preload  once we
 * cut over to production this is one-way. Permissions-Policy allows
 * camera for OUR OWN origin only (2026-08: the live-selfie check uses
 * getUserMedia on /dashboard/profile; embedded third-party content
 * still can't touch it) and disables microphone / geolocation.
 *
 * NOTE: `'unsafe-inline'` on `script-src` is the standard Next.js
 * starting position because Next emits inline bootstrap scripts. The
 * Phase 9.x hardening pass swaps to nonce-based CSP once we verify
 * nothing legitimate breaks under report-only mode. Tracked at
 * docs/popia/ENCRYPTION_INVENTORY.md "Open items".
 */
function securityHeaders(nonce?: string): Record<string, string> {
  const csp = [
    "default-src 'self'",
    // Phase 26.4 (security audit)  `unsafe-eval` is DEV-ONLY (Turbopack HMR
    // needs eval). Production ships without it, so CSP keeps real teeth as an
    // XSS backstop. `unsafe-inline` stays until the nonce-CSP pre-launch item.
    //
    // 2026-08-19: `'wasm-unsafe-eval'` is REQUIRED in production for the
    // live-selfie check  Chrome/Edge refuse `WebAssembly.instantiate`
    // without it, so MediaPipe hung forever on "loading the checker"
    // (a user reported the endless spinner; dev worked only because
    // `unsafe-eval` implies wasm). It permits WebAssembly compilation
    // ONLY  it does NOT re-open `eval()` for JavaScript, so the XSS
    // backstop stays intact.
    //
    // 2026-12-07 (security audit, C7): production pages no longer allow
    // inline scripts. Each request gets a one-time nonce; Next.js reads
    // it from the Content-Security-Policy REQUEST header (set in
    // `proxy` below) and stamps it on its own bootstrap scripts, so an
    // injected `<script>` without the nonce does not run. Every page is
    // rendered per request, which is what makes a nonce possible. Dev
    // keeps the loose policy because the dev tooling injects scripts.
    // No 'strict-dynamic': 'self' must keep working for the MediaPipe
    // loader and the service worker.
    process.env.NODE_ENV === "development"
      ? "script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'"
      : nonce
        ? `script-src 'self' 'nonce-${nonce}' 'wasm-unsafe-eval'`
        : "script-src 'self' 'wasm-unsafe-eval'",
    // MediaPipe loads its wasm glue through a worker/blob URL.
    "worker-src 'self' blob:",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    // `upgrade-insecure-requests` is correct in production (always
    // https) but breaks the Phase 12 E2E server, which runs the
    // production build over plain http on localhost  Chromium upgrades
    // same-origin navigations to https:// and fails with
    // ERR_SSL_PROTOCOL_ERROR. SEBENZA_E2E_HTTP=1 is set ONLY by
    // playwright.config.ts; it must never be set in a real deployment.
    ...(process.env.SEBENZA_E2E_HTTP === "1"
      ? []
      : ["upgrade-insecure-requests"]),
  ].join("; ");

  return {
    "Content-Security-Policy": csp,
    "Strict-Transport-Security":
      "max-age=63072000; includeSubDomains; preload",
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy":
      "camera=(self), microphone=(), geolocation=(), interest-cohort=()",
    "Cross-Origin-Opener-Policy": "same-origin",
  };
}

function withSecurityHeaders(
  response: NextResponse,
  nonce?: string,
): NextResponse {
  const headers = securityHeaders(nonce);
  for (const [k, v] of Object.entries(headers)) {
    response.headers.set(k, v);
  }
  return response;
}

export default function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // 2026-12-07 (security audit): scanner probes (/.env, /wp-login.php,
  // /phpmyadmin ...) are answered by a tiny route that logs the source
  // for /admin/security and returns a bare 404, instead of rendering
  // the full branded not-found page for every bot.
  if (isProbePath(pathname)) {
    const headers = new Headers(request.headers);
    headers.set(PROBE_PATH_HEADER, pathname.slice(0, 300));
    const url = request.nextUrl.clone();
    url.pathname = "/api/security/probe";
    url.search = "";
    return withSecurityHeaders(
      NextResponse.rewrite(url, { request: { headers } }),
    );
  }

  if (isProtected(pathname)) {
    // We use Better Auth's default cookie config (no custom `cookiePrefix`
    // in lib/auth/server.ts), so `getSessionCookie(request)` with no opts
    // finds `better-auth.session_token`. Drift here is the bug class that
    // bounces every authenticated user back to /sign-in  see commit history.
    const cookie = getSessionCookie(request);
    if (!cookie) {
      const url = request.nextUrl.clone();
      url.pathname = "/sign-in";
      url.search = `?next=${encodeURIComponent(pathname + search)}`;
      return withSecurityHeaders(NextResponse.redirect(url));
    }
  }

  // One nonce per page request. The policy goes on the REQUEST so the
  // renderer can read the nonce, and on the RESPONSE so the browser
  // enforces it. next-intl copies the request headers it is given onto
  // the request it forwards, so the header survives the locale step.
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(
    "Content-Security-Policy",
    securityHeaders(nonce)["Content-Security-Policy"]!,
  );
  requestHeaders.set("x-nonce", nonce);
  const forwarded = new NextRequest(request, { headers: requestHeaders });
  return withSecurityHeaders(intl(forwarded), nonce);
}

export const config = {
  matcher: [
    "/((?!api|_next|_vercel|.*\\..*).*)",
    // Dotted paths are skipped above (static files). These two bring
    // back only the ones a scanner asks for; see lib/security/probe-paths.
    "/(.*\\.(?:php|php5|php7|phtml|asp|aspx|jsp|jspx|cgi|env|sql|bak|old|orig|swp|ini|pem|key|tar|tgz|gz|zip|rar|7z))",
    "/(\\.(?:env|git|svn|hg|aws|ssh|docker|vscode|DS_Store|htaccess|htpasswd).*)",
  ],
};
