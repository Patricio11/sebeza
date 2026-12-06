"use client";

/**
 * "I already have this": one tap moves a skill from "to learn" onto the
 * seeker's profile. Shows the result at once (no waiting on the page to
 * come back), then refreshes so the ring and the route tick over.
 */

import { useState, useTransition } from "react";
import { Check } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { markSkillAlreadyHeld } from "@/lib/seeker/have-skill";

export interface HaveSkillLabels {
  have: string;
  having: string;
  had: string;
  hadHint: string;
}

export function HaveSkillButton({
  skillSlug,
  labels,
  compact = false,
}: {
  skillSlug: string;
  labels: HaveSkillLabels;
  compact?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (done) {
    return (
      <span className="compass-pop inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-[color:var(--color-brand-strong)]">
        <span className="inline-flex items-center gap-1.5 font-medium">
          <span className="inline-flex size-5 items-center justify-center rounded-full bg-[color:var(--color-brand)] text-[color:var(--color-paper)]">
            <Check className="size-3" aria-hidden="true" />
          </span>
          {labels.had}
        </span>
        {!compact && (
          <span className="text-xs text-[color:var(--color-ink-soft)]">
            {labels.hadHint}
          </span>
        )}
      </span>
    );
  }

  function run() {
    startTransition(async () => {
      setError(null);
      const res = await markSkillAlreadyHeld(skillSlug);
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setDone(true);
      router.refresh();
    });
  }

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={run}
        disabled={pending}
        className={
          "inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-pill)] border border-[color:var(--color-ink)] bg-[color:var(--color-paper)] font-medium text-[color:var(--color-ink)] transition-[transform,background-color] duration-150 hover:bg-[color:var(--color-surface-sunk)] active:scale-[0.97] disabled:opacity-60 " +
          (compact ? "px-3 py-1 text-xs" : "px-4 py-2 text-sm")
        }
      >
        <Check className="size-3.5" aria-hidden="true" />
        {pending ? labels.having : labels.have}
      </button>
      {error && (
        <span role="alert" className="text-xs text-[color:var(--color-danger)]">
          {error}
        </span>
      )}
    </span>
  );
}
