"use client";

import { useTranslations } from "next-intl";
import { suggestEmailFix } from "@/lib/auth/email-typo";

/**
 * 2026-12-08: shown under a sign-up email field when the domain is a
 * known typing slip ("gmail.co"). One tap applies the fix. It never
 * blocks the form: the person may really own the address they typed.
 */
export function EmailTypoHint({
  email,
  onAccept,
}: {
  email: string;
  onAccept: (fixed: string) => void;
}) {
  const t = useTranslations("auth.common");
  const suggestion = suggestEmailFix(email);
  if (!suggestion) return null;
  return (
    <p
      role="status"
      className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[var(--radius-sm)] border border-[color:var(--color-accent)] bg-[color:var(--color-accent-tint)] px-3 py-2 text-sm text-[color:var(--color-ink)]"
    >
      <span className="min-w-0 break-all">
        {t("emailTypoQuestion", { suggestion })}
      </span>
      <button
        type="button"
        onClick={() => onAccept(suggestion)}
        className="min-h-11 rounded-[var(--radius-pill)] px-2 text-sm font-medium text-[color:var(--color-brand-strong)] underline underline-offset-4"
      >
        {t("emailTypoUse")}
      </button>
    </p>
  );
}
