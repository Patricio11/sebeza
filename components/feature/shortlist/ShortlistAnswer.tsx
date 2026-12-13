"use client";

/**
 * The two answer buttons under each person on a shortlist page
 * (2026-12-13). The reader has no account; the link token is the proof
 * (lib/vacancy/share-respond.ts). An answer is an opinion for the
 * sender and can be changed while the link works.
 */

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Check, ThumbsUp, Clock } from "lucide-react";
import { answerShortlist } from "@/lib/vacancy/share-respond";

type Answer = "interested" | "not_now";

export function ShortlistAnswer({
  token,
  invitationId,
  initial,
  orgName,
  personName,
}: {
  token: string;
  invitationId: string;
  initial: Answer | null;
  orgName: string;
  personName: string;
}) {
  const t = useTranslations("shortlist.answer");
  const [answer, setAnswer] = useState<Answer | null>(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function send(next: Answer) {
    if (pending || next === answer) return;
    setError(null);
    const previous = answer;
    setAnswer(next);
    startTransition(async () => {
      const res = await answerShortlist({ token, invitationId, response: next });
      if (!res.ok) {
        setAnswer(previous);
        setError(res.reason === "slow_down" ? t("slow") : t("error"));
      }
    });
  }

  const base =
    "inline-flex h-10 items-center gap-1.5 rounded-[var(--radius-pill)] border-2 px-4 text-sm font-medium transition-colors disabled:cursor-wait";
  const on =
    "border-[color:var(--color-ink)] bg-[color:var(--color-ink)] text-[color:var(--color-paper)]";
  const off =
    "border-[color:var(--color-ink)] text-[color:var(--color-ink)] hover:bg-[color:var(--color-ink)] hover:text-[color:var(--color-paper)]";

  return (
    <div className="flex flex-col items-start gap-1.5">
      <div
        role="group"
        aria-label={t("groupAria", { name: personName })}
        className="flex flex-wrap gap-2"
      >
        <button
          type="button"
          aria-pressed={answer === "interested"}
          disabled={pending}
          onClick={() => send("interested")}
          className={`${base} ${answer === "interested" ? on : off}`}
        >
          <ThumbsUp className="size-4" aria-hidden="true" />
          {t("interested")}
        </button>
        <button
          type="button"
          aria-pressed={answer === "not_now"}
          disabled={pending}
          onClick={() => send("not_now")}
          className={`${base} ${answer === "not_now" ? on : off}`}
        >
          <Clock className="size-4" aria-hidden="true" />
          {t("notNow")}
        </button>
      </div>
      <p
        aria-live="polite"
        className="min-h-4 text-xs text-[color:var(--color-ink-soft)]"
      >
        {error ? (
          <span className="text-[color:var(--color-danger)]">{error}</span>
        ) : answer && !pending ? (
          <span className="inline-flex items-center gap-1">
            <Check className="size-3" aria-hidden="true" />
            {t("saved", { org: orgName })}
          </span>
        ) : null}
      </p>
    </div>
  );
}
