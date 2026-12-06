"use client";

/**
 * Quick check: two practice questions for one skill. The seeker thinks of
 * an answer, reveals what a good answer covers, and judges themselves.
 *
 * Nothing is stored or sent: no score, no badge, no server call. The only
 * outcome is an honest nudge toward "I already have this" or "add it to
 * my list", both of which sit right next to this on the card.
 */

import { useState } from "react";
import { Check, Eye, RotateCcw } from "lucide-react";

import type { PracticeQuestion } from "@/lib/blueprints/practice";

export interface PracticeLabels {
  /** "Question {n} of {total}" already formatted per question. */
  counter: string[];
  think: string;
  reveal: string;
  covers: string;
  yes: string;
  notYet: string;
  resultAll: string;
  resultSome: string;
  resultNone: string;
  again: string;
  honest: string;
}

export function PracticeCheck({
  questions,
  labels,
}: {
  questions: PracticeQuestion[];
  labels: PracticeLabels;
}) {
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [yes, setYes] = useState(0);

  const total = questions.length;
  const done = index >= total;
  const current = questions[index];

  function answer(could: boolean) {
    if (could) setYes((n) => n + 1);
    setRevealed(false);
    setIndex((i) => i + 1);
  }

  function restart() {
    setIndex(0);
    setYes(0);
    setRevealed(false);
  }

  if (done || !current) {
    const message =
      yes === total
        ? labels.resultAll
        : yes === 0
          ? labels.resultNone
          : labels.resultSome;
    return (
      <div className="compass-pop" aria-live="polite">
        <p className="text-sm text-[color:var(--color-ink)]">{message}</p>
        <p className="mt-1 text-xs text-[color:var(--color-ink-soft)]">
          {labels.honest}
        </p>
        <button
          type="button"
          onClick={restart}
          className="mt-2 inline-flex min-h-9 items-center gap-1.5 text-xs uppercase tracking-[0.18em] text-[color:var(--color-ink-soft)] hover:text-[color:var(--color-ink)]"
        >
          <RotateCcw className="size-3.5" aria-hidden="true" />
          {labels.again}
        </button>
      </div>
    );
  }

  return (
    <div aria-live="polite">
      <div className="flex items-center gap-2">
        <span className="text-[0.62rem] uppercase tracking-[0.2em] text-[color:var(--color-ink-soft)]">
          {labels.counter[index]}
        </span>
        <span aria-hidden="true" className="flex items-center gap-1">
          {questions.map((_, i) => (
            <span
              key={i}
              className={
                "h-1 w-5 rounded-full transition-colors duration-300 " +
                (i <= index
                  ? "bg-[color:var(--color-accent)]"
                  : "bg-[color:var(--color-surface-sunk)]")
              }
            />
          ))}
        </span>
      </div>
      <p className="mt-2 font-display text-lg leading-snug text-[color:var(--color-ink)]">
        {current.q}
      </p>

      {!revealed ? (
        <div className="mt-3">
          <p className="text-xs text-[color:var(--color-ink-soft)]">
            {labels.think}
          </p>
          <button
            type="button"
            onClick={() => setRevealed(true)}
            className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-pill)] border border-[color:var(--color-ink)] bg-[color:var(--color-paper)] px-4 py-2 text-sm font-medium text-[color:var(--color-ink)] transition-transform duration-150 active:scale-[0.97]"
          >
            <Eye className="size-3.5" aria-hidden="true" />
            {labels.reveal}
          </button>
        </div>
      ) : (
        <div className="compass-reveal mt-3">
          <p className="text-[0.62rem] uppercase tracking-[0.2em] text-[color:var(--color-ink-soft)]">
            {labels.covers}
          </p>
          <ul className="mt-1.5 grid gap-1">
            {current.good.map((point) => (
              <li
                key={point}
                className="flex items-start gap-2 text-sm text-[color:var(--color-ink)]"
              >
                <Check
                  className="mt-0.5 size-3.5 shrink-0 text-[color:var(--color-brand)]"
                  aria-hidden="true"
                />
                {point}
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => answer(true)}
              className="inline-flex min-h-9 items-center rounded-[var(--radius-pill)] bg-[color:var(--color-brand)] px-4 py-2 text-sm font-medium text-[color:var(--color-paper)] transition-transform duration-150 active:scale-[0.97]"
            >
              {labels.yes}
            </button>
            <button
              type="button"
              onClick={() => answer(false)}
              className="inline-flex min-h-9 items-center rounded-[var(--radius-pill)] border border-[color:var(--color-hairline)] bg-[color:var(--color-paper)] px-4 py-2 text-sm text-[color:var(--color-ink)] transition-transform duration-150 active:scale-[0.97]"
            >
              {labels.notYet}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
