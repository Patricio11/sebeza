/**
 * Readiness ring: covered / total drawn as one SVG arc. No chart
 * library, no client JS. It draws itself on load (CSS keyframe) and
 * glides to the new value when the page refreshes after a skill is
 * added (CSS transition on the same property). Both are switched off
 * by the global reduced-motion rule.
 */

import { Check } from "lucide-react";

export function ReadinessRing({
  covered,
  total,
  size = 96,
  label,
}: {
  covered: number;
  total: number;
  size?: number;
  /** Full sentence for screen readers, e.g. "2 of 3 core skills". */
  label: string;
}) {
  const stroke = size >= 80 ? 8 : 5;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = total > 0 ? Math.min(1, covered / total) : 0;
  const done = total > 0 && covered >= total;
  const big = size >= 80;

  return (
    <div
      role="img"
      aria-label={label}
      className="relative shrink-0"
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
        aria-hidden="true"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          className="stroke-[color:var(--color-surface-sunk)]"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          className={
            "compass-ring " +
            (done
              ? "stroke-[color:var(--color-brand)]"
              : "stroke-[color:var(--color-accent)]")
          }
          style={
            {
              strokeDashoffset: c * (1 - pct),
              "--ring-c": c,
            } as React.CSSProperties
          }
        />
      </svg>
      <div
        aria-hidden="true"
        className="absolute inset-0 flex items-center justify-center"
      >
        {done ? (
          <span
            className="compass-pop inline-flex items-center justify-center rounded-full bg-[color:var(--color-brand)] text-[color:var(--color-paper)]"
            style={{ width: size * 0.42, height: size * 0.42 }}
          >
            <Check className={big ? "size-5" : "size-3"} />
          </span>
        ) : (
          <span
            className={
              "font-display tabular text-[color:var(--color-ink)] " +
              (big ? "text-2xl" : "text-[0.7rem]")
            }
          >
            {covered}
            <span className="text-[color:var(--color-ink-soft)]">/{total}</span>
          </span>
        )}
      </div>
    </div>
  );
}
