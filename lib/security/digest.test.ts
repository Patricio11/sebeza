/**
 * 2026-12-07 security audit (C14): when the daily digest is worth an
 * email, and what it leads with.
 */
import { describe, expect, it } from "vitest";
import { FAILED_SIGNIN_ALERT_AT, summariseDigest } from "@/lib/security/digest";
import { securityDigestEmail } from "@/lib/email/templates/security-digest";

const since = new Date("2026-12-06T05:30:00Z");

describe("security digest", () => {
  it("stays silent on a day of ordinary noise", () => {
    const d = summariseDigest(
      since,
      [
        { kind: "auth.signin.failed", attempts: FAILED_SIGNIN_ALERT_AT - 1, sources: 12 },
        { kind: "probe.scanner", attempts: 900, sources: 40 },
        { kind: "cron.ok", attempts: 23, sources: 1 },
        { kind: "auth.admin.signin", attempts: 2, sources: 1 },
      ],
      [],
    );
    expect(d.worthSending).toBe(false);
    expect(d.lines).toEqual([]);
    expect(d.scannerProbes).toBe(900);
  });

  it("alerts on a burst of failed sign-ins", () => {
    const d = summariseDigest(
      since,
      [{ kind: "auth.signin.failed", attempts: FAILED_SIGNIN_ALERT_AT, sources: 3 }],
      [],
    );
    expect(d.worthSending).toBe(true);
    expect(d.lines[0]?.kind).toBe("auth.signin.failed");
  });

  it("leads with a second-factor lock and says what to do", () => {
    const d = summariseDigest(
      since,
      [
        { kind: "authz.denied", attempts: 40, sources: 2 },
        { kind: "auth.2fa.locked", attempts: 1, sources: 1 },
        { kind: "auth.2fa.failed", attempts: 30, sources: 6 },
      ],
      [{ ip: "203.0.113.9", attempts: 31 }],
    );
    expect(d.lines.map((l) => l.kind)).toEqual([
      "auth.2fa.locked",
      "authz.denied",
      "auth.2fa.failed",
    ]);
    const mail = securityDigestEmail(d);
    expect(mail.subject).toMatch(/locked/i);
    expect(mail.html).toContain("203.0.113.9");
    expect(mail.html).toContain("/admin/security?show=attacks");
    expect(mail.html).not.toContain(String.fromCharCode(8212));
  });

  it("escapes whatever is stored as a source address", () => {
    const d = summariseDigest(
      since,
      [{ kind: "cron.unauthorized", attempts: 1, sources: 1 }],
      [{ ip: "<img src=x>", attempts: 1 }],
    );
    expect(securityDigestEmail(d).html).not.toContain("<img src=x>");
  });
});
