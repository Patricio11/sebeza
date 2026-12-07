/**
 * 2026-12-07 security audit: regression tests for the pure pieces of
 * the fixes. Each case below is an attack that worked before the fix.
 */
import { afterEach, describe, expect, it } from "vitest";
import { clientIpFromHeaders } from "@/lib/rate-limit/ip-headers";
import { safeInternalPath } from "@/lib/nav/safe-internal-path";
import { isProbePath } from "@/lib/security/probe-paths";
import { isAllowedPushEndpoint } from "@/lib/push/config";

const h = (o: Record<string, string>) => new Headers(o);

describe("client address resolution", () => {
  afterEach(() => {
    delete process.env.SEBENZA_CLIENT_IP_HEADER;
  });

  it("ignores the address a client typed at the front of X-Forwarded-For", () => {
    // nginx appends the real socket address; the left entry is spoofable.
    expect(
      clientIpFromHeaders(h({ "x-forwarded-for": "1.2.3.4, 203.0.113.9" })),
    ).toBe("203.0.113.9");
  });

  it("prefers the proxy-set X-Real-IP", () => {
    expect(
      clientIpFromHeaders(
        h({ "x-real-ip": "203.0.113.9", "x-forwarded-for": "1.2.3.4" }),
      ),
    ).toBe("203.0.113.9");
  });

  it("reads only the configured header when one is set", () => {
    process.env.SEBENZA_CLIENT_IP_HEADER = "cf-connecting-ip";
    expect(
      clientIpFromHeaders(
        h({ "cf-connecting-ip": "198.51.100.7", "x-real-ip": "10.0.0.1" }),
      ),
    ).toBe("198.51.100.7");
    expect(clientIpFromHeaders(h({ "x-real-ip": "10.0.0.1" }))).toBeNull();
  });

  it("rejects values that are not addresses", () => {
    expect(clientIpFromHeaders(h({ "x-real-ip": "<script>" }))).toBeNull();
    expect(clientIpFromHeaders(h({}))).toBeNull();
  });
});

describe("safeInternalPath control characters", () => {
  it.each([
    "/\t/evil.example",
    "/\n/evil.example",
    "/\r/evil.example",
    "/ /evil.example",
    "/\u0000/evil.example",
    "/\u007f/evil.example",
  ])("refuses %j", (raw) => {
    expect(safeInternalPath(raw, "/dashboard")).toBe("/dashboard");
  });

  it("still allows ordinary internal paths", () => {
    expect(safeInternalPath("/employer/vacancies?tab=open", "/x")).toBe(
      "/employer/vacancies?tab=open",
    );
  });
});

describe("scanner probe paths", () => {
  it.each([
    "/.env",
    "/.env.local",
    "/.git/config",
    "/wp-login.php",
    "/en/wp-admin/setup-config.php",
    "/phpmyadmin/index.php",
    "/backup.sql",
    "/vendor/phpunit/phpunit/src/Util/PHP/eval-stdin.php",
    "/cgi-bin/luci",
  ])("flags %s", (p) => {
    expect(isProbePath(p)).toBe(true);
  });

  it.each([
    "/",
    "/en",
    "/search",
    "/p/lerato-n",
    "/talent/in/rustenburg",
    "/employers",
    "/dashboard/profile",
    "/admin/security",
    "/sign-up/employer",
    "/help/keeping-your-account-safe",
    "/.well-known/security.txt",
  ])("leaves the real page %s alone", (p) => {
    expect(isProbePath(p)).toBe(false);
  });
});

describe("web push endpoint allowlist", () => {
  it.each([
    "https://fcm.googleapis.com/fcm/send/abc",
    "https://updates.push.services.mozilla.com/wpush/v2/abc",
    "https://wns2-par02p.notify.windows.com/w/?token=abc",
    "https://web.push.apple.com/abc",
  ])("accepts the real push service %s", (u) => {
    expect(isAllowedPushEndpoint(u)).toBe(true);
  });

  it.each([
    "https://127.0.0.1:8443/x",
    "https://169.254.169.254/latest/meta-data/",
    "http://fcm.googleapis.com/fcm/send/abc",
    "https://localhost/x",
    "https://fcm.googleapis.com.evil.example/x",
    "https://evilfcm.googleapis.com.attacker.example/x",
    "https://user:pass@fcm.googleapis.com/x",
    "https://fcm.googleapis.com:5432/x",
    "not a url",
  ])("refuses %s", (u) => {
    expect(isAllowedPushEndpoint(u)).toBe(false);
  });
});
