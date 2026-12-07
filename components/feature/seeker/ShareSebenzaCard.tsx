"use client";

/**
 * "Know someone looking for work?" (2026-12-07). One tap opens WhatsApp
 * with a ready message and a link back to Sebenza; a second button
 * copies the link for any other app.
 *
 * The link carries the channel and the sharer's town only (see
 * lib/attribution/share.ts): no user id, no handle. The message is in
 * the sharer's own language because it is their words to a friend.
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Link2, MessageCircle } from "lucide-react";

import { shareSebenzaUrl, whatsappShareHref } from "@/lib/attribution/share";

export function ShareSebenzaCard({
  siteUrl,
  citySlug,
}: {
  siteUrl: string;
  citySlug: string | null;
}) {
  const t = useTranslations("shareSebenza");
  const [copied, setCopied] = useState(false);

  const waHref = whatsappShareHref(
    t("message", { url: shareSebenzaUrl(siteUrl, "whatsapp", citySlug) }),
  );

  async function copy() {
    try {
      await navigator.clipboard.writeText(shareSebenzaUrl(siteUrl, "copy", citySlug));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard blocked (old browser, insecure context): the
      // WhatsApp button still works, so stay quiet.
    }
  }

  return (
    <section
      aria-labelledby="share-sebenza-h"
      className="rounded-[var(--radius-md)] border border-[color:var(--color-hairline)] border-l-4 border-l-[color:var(--color-brand)] bg-[color:var(--color-surface)] p-6"
    >
      <h2 id="share-sebenza-h" className="font-display text-lg">
        {t("title")}
      </h2>
      <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-[color:var(--color-ink-soft)]">
        {t("body")}
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <a
          href={waHref}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-pill)] bg-[color:var(--color-brand)] px-5 py-2.5 text-sm font-medium text-white transition-transform hover:-translate-y-0.5"
        >
          <MessageCircle className="size-4" aria-hidden="true" />
          {t("whatsapp")}
        </a>
        <button
          type="button"
          onClick={copy}
          className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-pill)] border border-[color:var(--color-ink)] px-5 py-2.5 text-sm font-medium text-[color:var(--color-ink)] transition-colors hover:bg-[color:var(--color-ink)] hover:text-[color:var(--color-surface)]"
        >
          {copied ? (
            <Check className="size-4" aria-hidden="true" />
          ) : (
            <Link2 className="size-4" aria-hidden="true" />
          )}
          <span aria-live="polite">{copied ? t("copied") : t("copy")}</span>
        </button>
      </div>
    </section>
  );
}
