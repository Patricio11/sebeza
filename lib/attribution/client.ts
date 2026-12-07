"use client";

/**
 * Browser half of the sign-up source (see ./source.ts).
 *
 * The first touch is held in memory for the visit, which covers the
 * usual journey (land, read, sign up) without storing anything on the
 * device. It is written to sessionStorage, so it also survives a
 * reload, ONLY when the visitor accepted analytics cookies.
 */

import { CONSENT_COOKIE_NAME } from "@/lib/cookies/consent-shared";
import {
  SOURCE_STORAGE_KEY,
  sanitizeSource,
  sourceFromVisit,
  type SignupSource,
} from "./source";

let firstTouch: SignupSource | null | undefined;

function analyticsAllowed(): boolean {
  try {
    const row = document.cookie
      .split("; ")
      .find((c) => c.startsWith(`${CONSENT_COOKIE_NAME}=`));
    return !!row && decodeURIComponent(row.split("=")[1] ?? "").includes("analytics:1");
  } catch {
    return false;
  }
}

/** Call on every page view; only the first one of a visit is kept. */
export function noteVisit(): void {
  if (typeof window === "undefined") return;
  if (firstTouch === undefined) {
    let stored: SignupSource | null = null;
    try {
      const raw = window.sessionStorage.getItem(SOURCE_STORAGE_KEY);
      stored = raw ? sanitizeSource(JSON.parse(raw)) : null;
    } catch {
      stored = null;
    }
    firstTouch =
      stored ??
      sourceFromVisit({
        referrer: document.referrer || null,
        search: window.location.search,
        pathname: window.location.pathname,
        ownHost: window.location.hostname,
      });
  }
  if (firstTouch && analyticsAllowed()) {
    try {
      window.sessionStorage.setItem(SOURCE_STORAGE_KEY, JSON.stringify(firstTouch));
    } catch {
      // Storage unavailable (private mode): memory still holds it.
    }
  }
}

/** The first touch of this visit, for the sign-up forms to send along. */
export function readFirstTouch(): SignupSource | undefined {
  if (firstTouch === undefined) noteVisit();
  return firstTouch ?? undefined;
}
