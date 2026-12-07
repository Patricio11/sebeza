/**
 * Phase 9.23: public landing for the contact named in an employment
 * verification request. No sign-in; the token in the URL is the only
 * credential.
 *
 * 2026-12-07 (security audit, C1): OPENING this page never records
 * anything. It used to record the answer straight from the emailed
 * link (`?outcome=verified`), so a mail scanner that pre-opens links
 * could confirm someone's employment with no human involved. Now the
 * page only reads, and the answer is recorded by a button the person
 * presses: a plain form POST to `submitVerificationResponse`.
 *
 *   ?outcome=...   which button to put first (it came from the email)
 *   ?recorded=...  the answer was just recorded; show the thank-you
 *
 * The token is cleared from the row once answered, so a second visit
 * shows "already handled" or the invalid-link panel.
 */

import { setRequestLocale } from "next-intl/server";
import { submitVerificationResponse } from "@/lib/profile/employment-verification";
import { previewVerificationByToken } from "@/lib/profile/employment-verification-internal";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";
import {
  CheckCircle2,
  AlertCircle,
  ShieldOff,
  Clock,
  HelpCircle,
} from "lucide-react";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

type Outcome = "verified" | "declined" | "disputed";

function parseOutcome(raw: string | undefined): Outcome | null {
  if (raw === "verified" || raw === "declined" || raw === "disputed") return raw;
  return null;
}

export default async function VerifyEmploymentPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; token: string }>;
  searchParams: Promise<{ outcome?: string; recorded?: string }>;
}) {
  const { locale, token } = await params;
  setRequestLocale(locale);
  const { outcome: outcomeRaw, recorded } = await searchParams;
  const preferred = parseOutcome(outcomeRaw);
  const preview = await previewVerificationByToken(token);

  let panel: React.ReactNode;
  if (preview && preview.state === "pending" && !preview.expired) {
    panel = <AskPanel token={token} preferred={preferred} preview={preview} />;
  } else if (preview?.expired) {
    panel = <ExpiredPanel />;
  } else if (preview) {
    panel = <AlreadyHandledPanel />;
  } else if (parseOutcome(recorded)) {
    panel = <RecordedPanel outcome={parseOutcome(recorded)!} />;
  } else if (recorded === "already_resolved") {
    panel = <AlreadyHandledPanel />;
  } else if (recorded === "expired") {
    panel = <ExpiredPanel />;
  } else {
    panel = <InvalidPanel />;
  }

  return (
    <div className="min-h-screen bg-[color:var(--color-paper)]">
      <SiteHeader />
      <main className="mx-auto max-w-2xl px-5 py-12 md:py-20">
        <div className="text-[0.7rem] uppercase tracking-[0.24em] text-[color:var(--color-ink-soft)]">
          Sebenza · employment verification
        </div>
        {panel}
        <p className="mt-10 text-xs text-[color:var(--color-ink-soft)]">
          POPIA &sect;11: lawful basis for processing your data here is
          performance of an employment-services platform under the seeker&rsquo;s
          recorded consent. Your email is deleted from our records
          immediately on response, or within 14 days of the original request
          if you don&rsquo;t answer.
        </p>
      </main>
      <SiteFooter />
    </div>
  );
}

const CHOICES: Array<{
  outcome: Outcome;
  label: string;
  icon: typeof CheckCircle2;
  quiet: string;
}> = [
  {
    outcome: "verified",
    label: "Yes, they work here",
    icon: CheckCircle2,
    quiet:
      "border border-[color:var(--color-brand)] bg-[color:var(--color-surface)] text-[color:var(--color-brand-strong)]",
  },
  {
    outcome: "declined",
    label: "I can’t confirm",
    icon: AlertCircle,
    quiet:
      "border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] text-[color:var(--color-ink)]",
  },
  {
    outcome: "disputed",
    label: "I’m not this person’s employer",
    icon: ShieldOff,
    quiet:
      "border border-[color:var(--color-danger)] bg-[color:var(--color-danger)]/5 text-[color:var(--color-danger)]",
  },
];

function AskPanel({
  token,
  preferred,
  preview,
}: {
  token: string;
  preferred: Outcome | null;
  preview: { contactName: string; seekerName: string; orgName: string };
}) {
  // The answer chosen in the email comes first and is the filled button.
  const ordered = preferred
    ? [
        ...CHOICES.filter((c) => c.outcome === preferred),
        ...CHOICES.filter((c) => c.outcome !== preferred),
      ]
    : CHOICES;
  return (
    <div className="mt-4 rounded-[var(--radius-md)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] p-6">
      <HelpCircle
        className="size-8 text-[color:var(--color-ink-soft)]"
        aria-hidden="true"
      />
      <h1 className="mt-4 font-display text-2xl">
        Does {preview.seekerName} work at {preview.orgName}?
      </h1>
      <p className="mt-2 text-sm text-[color:var(--color-ink)]">
        Hi {preview.contactName}. <strong>{preview.seekerName}</strong> named
        you as someone at <strong>{preview.orgName}</strong> who can confirm
        they currently work there.{" "}
        {preferred
          ? "Press the button to record your answer. Nothing has been recorded yet."
          : "Choose one answer below."}
      </p>
      <p className="mt-2 text-xs text-[color:var(--color-ink-soft)]">
        If you confirm, their profile shows &ldquo;Confirmed by a named
        contact&rdquo; for 12 months. If you weren&rsquo;t expecting this,
        you can ignore it: the request expires within 14 days and your
        email is deleted from our records.
      </p>
      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        {ordered.map((c, i) => {
          const Icon = c.icon;
          const filled = preferred !== null && i === 0;
          return (
            <form key={c.outcome} action={submitVerificationResponse}>
              <input type="hidden" name="token" value={token} />
              <input type="hidden" name="outcome" value={c.outcome} />
              <button
                type="submit"
                className={
                  "inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-[var(--radius-pill)] px-4 py-2 text-sm font-medium sm:w-auto " +
                  (filled
                    ? "border border-[color:var(--color-brand-strong)] bg-[color:var(--color-brand-strong)] text-[color:var(--color-paper)]"
                    : c.quiet)
                }
              >
                <Icon className="size-4" aria-hidden="true" />
                {c.label}
              </button>
            </form>
          );
        })}
      </div>
    </div>
  );
}

function RecordedPanel({ outcome }: { outcome: Outcome }) {
  if (outcome === "verified") {
    return (
      <div className="mt-4 rounded-[var(--radius-md)] border-2 border-[color:var(--color-brand)] bg-[color:var(--color-brand-tint)] p-6">
        <CheckCircle2
          className="size-8 text-[color:var(--color-brand-strong)]"
          aria-hidden="true"
        />
        <h1 className="mt-4 font-display text-2xl">Thanks for confirming</h1>
        <p className="mt-2 text-sm text-[color:var(--color-ink)]">
          Your answer is recorded. Their public profile now shows
          &ldquo;Confirmed by a named contact&rdquo;, dated this month.
        </p>
        <p className="mt-3 text-xs text-[color:var(--color-ink-soft)]">
          Your email has been removed from our durable records. You can
          safely close this tab.
        </p>
      </div>
    );
  }
  if (outcome === "declined") {
    return (
      <div className="mt-4 rounded-[var(--radius-md)] border-2 border-[color:var(--color-accent)] bg-[color:var(--color-accent)]/5 p-6">
        <AlertCircle
          className="size-8 text-[color:var(--color-accent)]"
          aria-hidden="true"
        />
        <h1 className="mt-4 font-display text-2xl">Response recorded</h1>
        <p className="mt-2 text-sm text-[color:var(--color-ink)]">
          We&rsquo;ve noted that you can&rsquo;t confirm the employment.
          The seeker is told only that it was &ldquo;not confirmed&rdquo;.
          We never share which button you pressed.
        </p>
        <p className="mt-3 text-xs text-[color:var(--color-ink-soft)]">
          Your email has been removed from our durable records. You won&rsquo;t
          hear from us about this again.
        </p>
      </div>
    );
  }
  return (
    <div className="mt-4 rounded-[var(--radius-md)] border-2 border-[color:var(--color-danger)] bg-[color:var(--color-danger)]/5 p-6">
      <ShieldOff
        className="size-8 text-[color:var(--color-danger)]"
        aria-hidden="true"
      />
      <h1 className="mt-4 font-display text-2xl">Reported</h1>
      <p className="mt-2 text-sm text-[color:var(--color-ink)]">
        Thanks for the heads-up. We&rsquo;ve recorded that you aren&rsquo;t
        this person&rsquo;s employer. Our admin team reviews these reports.
      </p>
      <p className="mt-3 text-xs text-[color:var(--color-ink-soft)]">
        The seeker is told only that it was not confirmed. Your email has
        been removed from our durable records.
      </p>
    </div>
  );
}

function AlreadyHandledPanel() {
  return (
    <div className="mt-4 rounded-[var(--radius-md)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] p-6">
      <CheckCircle2
        className="size-8 text-[color:var(--color-ink-soft)]"
        aria-hidden="true"
      />
      <h1 className="mt-4 font-display text-2xl">Already handled</h1>
      <p className="mt-2 text-sm text-[color:var(--color-ink-soft)]">
        This request has already been answered. Nothing more to do; you can
        safely close this tab.
      </p>
    </div>
  );
}

function ExpiredPanel() {
  return (
    <div className="mt-4 rounded-[var(--radius-md)] border border-dashed border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] p-6">
      <Clock
        className="size-8 text-[color:var(--color-ink-soft)]"
        aria-hidden="true"
      />
      <h1 className="mt-4 font-display text-2xl">This request has expired</h1>
      <p className="mt-2 text-sm text-[color:var(--color-ink-soft)]">
        The 14-day window for this request has passed. Your email was
        deleted from our durable records.
      </p>
      <p className="mt-3 text-xs text-[color:var(--color-ink-soft)]">
        If the seeker wants to try again, they can send a fresh request
        from their dashboard.
      </p>
    </div>
  );
}

function InvalidPanel() {
  return (
    <div className="mt-4 rounded-[var(--radius-md)] border-2 border-[color:var(--color-danger)] bg-[color:var(--color-danger)]/5 p-6">
      <h1 className="font-display text-2xl">Link expired or invalid</h1>
      <p className="mt-2 text-sm text-[color:var(--color-ink-soft)]">
        This link has already been used, was withdrawn, or is not valid.
        Links expire 14 days after the original email. You can safely
        close this tab.
      </p>
    </div>
  );
}
