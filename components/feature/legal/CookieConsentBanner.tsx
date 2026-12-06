"use client";

/**
 * Phase 9  Cookie consent banner.
 *
 * Shown only when no consent cookie is on file. Two paths:
 *   - Accept all → essential + analytics
 *   - Essential only → essential only (analytics stays off  the
 *     default, no penalty)
 *
 * Plus a deep-link to the Privacy Policy. No dark patterns: the
 * Essential-only button is visually equivalent to Accept-all.
 */

import { useState, useTransition } from "react";
import { setCookieConsent } from "@/lib/cookies/consent";
import {
  CONSENT_COOKIE_NAME,
  CONSENT_MAX_AGE_SECONDS,
  encodeConsent,
} from "@/lib/cookies/consent-shared";

interface Props {
  /** Server-resolved: whether the cookie is already set. When true, render nothing. */
  alreadyDecided: boolean;
}

export function CookieConsentBanner({ alreadyDecided }: Props) {
  const [dismissed, setDismissed] = useState(alreadyDecided);
  const [pending, startTransition] = useTransition();

  function choose(analytics: boolean) {
    // Persist SYNCHRONOUSLY, before anything async: a navigation
    // cancels in-flight fetches, so the old hide-now-persist-later
    // design silently lost the choice on slow connections and the
    // banner re-asked on the next page. The cookie is httpOnly:false
    // by design (the server sets it that way), so the client may write
    // it, percent-encoded to byte-match the server's own format.
    document.cookie =
      `${CONSENT_COOKIE_NAME}=${encodeURIComponent(encodeConsent(analytics))}` +
      `; path=/; max-age=${CONSENT_MAX_AGE_SECONDS}; SameSite=Lax` +
      (window.location.protocol === "https:" ? "; Secure" : "");
    setDismissed(true);
    // The server action is now belt-and-braces: it re-sets the same
    // cookie and revalidates the layout so server renders agree. Its
    // failure no longer matters for persistence, so it is best-effort.
    startTransition(async () => {
      await setCookieConsent({ analytics }).catch(() => {});
    });
  }

  if (dismissed) return null;

  return (
    <div
      role="dialog"
      aria-label="Cookie preferences"
      className="fixed inset-x-0 bottom-0 z-50 border-t-2 border-[color:var(--color-ink)] bg-[color:var(--color-surface)] shadow-lg"
    >
      {/* Compact on phones: at 360px the old banner took a third of the
          first screen and sat on top of the hero search box. */}
      <div className="mx-auto flex max-w-[1200px] flex-col gap-2.5 px-4 py-3 md:flex-row md:items-center md:justify-between md:gap-4 md:px-6 md:py-5">
        <div className="max-w-[640px] text-[0.8rem] leading-snug text-[color:var(--color-ink)] md:text-sm md:leading-normal">
          <p className="hidden font-medium md:block">Cookies</p>
          <p className="text-[color:var(--color-ink-soft)] md:mt-1">
            We use essential cookies (sign-in session, locale, this consent
            choice). Optional analytics cookies help us count anonymous page
            views, no profile is built from your browsing. Read the{" "}
            <a href="/privacy" className="underline">
              Privacy Policy
            </a>
            .
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => choose(false)}
            disabled={pending}
            className="flex-1 whitespace-nowrap rounded-[var(--radius-pill)] border border-[color:var(--color-ink)] px-4 py-2 text-sm md:flex-none md:px-5 md:py-2.5 font-medium text-[color:var(--color-ink)] hover:bg-[color:var(--color-ink)] hover:text-[color:var(--color-paper)] disabled:opacity-60"
          >
            Essential only
          </button>
          <button
            type="button"
            onClick={() => choose(true)}
            disabled={pending}
            className="flex-1 whitespace-nowrap rounded-[var(--radius-pill)] bg-[color:var(--color-ink)] px-4 py-2 text-sm md:flex-none md:px-5 md:py-2.5 font-medium text-[color:var(--color-paper)] disabled:opacity-60"
          >
            Accept all
          </button>
        </div>
      </div>
    </div>
  );
}
