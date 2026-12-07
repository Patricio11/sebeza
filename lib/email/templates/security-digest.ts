/**
 * 2026-12-07 (security audit, C14): the daily security digest email
 * to administrators. Sent only on days when something crossed a
 * threshold (see lib/security/digest.ts). Carries counts and source
 * addresses only: never an email address or a name.
 */

import { emailShell, escapeHtml } from "./shell";
import type { SecurityDigest } from "@/lib/security/digest";

function origin(): string {
  return (
    process.env.NEXT_PUBLIC_APP_ORIGIN ??
    process.env.BETTER_AUTH_URL ??
    "http://localhost:3000"
  ).replace(/\/$/, "");
}

// Same tokens as the other admin emails (org-vetting-updates.ts).
const H1 =
  "font-family:'Fraunces',Georgia,serif;font-size:28px;line-height:1.18;margin:0 0 16px;color:#14110d;";
const P = "font-size:16px;line-height:1.6;margin:0 0 16px;color:#14110d;";
const SMALL = "font-size:13px;line-height:1.6;color:#5a5249;margin:0 0 12px;";
const EYEBROW =
  "font-size:11px;letter-spacing:.24em;text-transform:uppercase;color:#003d1f;margin:16px 0 8px;";
const BTN =
  "display:inline-block;background:#14110d;color:#fbf8f0;text-decoration:none;padding:14px 24px;border-radius:9999px;font-weight:500;";
const TD = "padding:8px 10px;border-bottom:1px solid #e4ded4;font-size:14px;color:#14110d;";

const TONE: Record<string, string> = {
  high: "#8c2727",
  medium: "#a06d2d",
  low: "#5a5a5a",
  info: "#5a5a5a",
};

export function securityDigestEmail(digest: SecurityDigest): {
  subject: string;
  html: string;
} {
  const high = digest.lines.some((l) => l.severity === "high");
  const subject = high
    ? "Sebenza security: an account was locked after repeated second-factor failures"
    : `Sebenza security: ${digest.lines.length} thing${digest.lines.length === 1 ? "" : "s"} to look at from the last 24 hours`;

  const rows = digest.lines
    .map(
      (l) => `
      <tr>
        <td style="${TD}"><strong style="color:${TONE[l.severity] ?? "#14110d"};">${escapeHtml(l.label)}</strong></td>
        <td style="${TD}text-align:right;">${l.attempts}</td>
        <td style="${TD}text-align:right;">${l.sources}</td>
      </tr>`,
    )
    .join("");

  const sources = digest.topSources.length
    ? `<p style="${P}">Busiest sources: ${digest.topSources
        .map((s) => `<code>${escapeHtml(s.ip)}</code> (${s.attempts})`)
        .join(", ")}. If one keeps coming back, block it at the server firewall.</p>`
    : "";

  const html = emailShell(`
    <p style="${EYEBROW}">Admin · security, last 24 hours</p>
    <h1 style="${H1}">${high ? "Someone has a password and is guessing second-factor codes" : "Activity worth a look"}</h1>
    <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;margin:0 0 20px;">
      <tr>
        <th align="left" style="${TD}font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:#5a5249;">What</th>
        <th align="right" style="${TD}font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:#5a5249;">Attempts</th>
        <th align="right" style="${TD}font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:#5a5249;">Sources</th>
      </tr>${rows}
    </table>
    ${sources}
    ${
      high
        ? `<p style="${P}">A second-factor lock means the password for that account is known to someone else. Open the page below, find the account, and have its password changed.</p>`
        : ""
    }
    <p style="margin:24px 0;">
      <a href="${origin()}/admin/security?show=attacks" style="${BTN}">Open System &amp; security</a>
    </p>
    <p style="${SMALL}">Background, for context only: ${digest.failedSignIns} failed sign-in${digest.failedSignIns === 1 ? "" : "s"} and ${digest.scannerProbes} scanner probe${digest.scannerProbes === 1 ? "" : "s"}. Every public site gets these.</p>
    <p style="${SMALL}">This email is sent only on days when something crossed a threshold. No email means a quiet day, or that the scheduled jobs have stopped: the same page shows which.</p>
  `);
  return { subject, html };
}
