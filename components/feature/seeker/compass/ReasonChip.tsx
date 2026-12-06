import type { GrowthReason } from "@/lib/mock/growth";

const PALETTE: Record<GrowthReason, string> = {
  demand_high:
    "border-[color:var(--color-accent)] bg-[color:var(--color-accent-tint)] text-[color:var(--color-accent)]",
  common_among_top_ranked:
    "border-[color:var(--color-brand)] bg-[color:var(--color-brand-tint)] text-[color:var(--color-brand-strong)]",
  missing_for_role:
    "border-[color:var(--color-ink)] bg-[color:var(--color-ink)] text-[color:var(--color-paper)]",
  adjacent_role:
    "border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] text-[color:var(--color-ink-soft)]",
  role_core:
    "border-[color:var(--color-danger)] bg-[color:var(--color-surface)] text-[color:var(--color-danger)]",
  role_expected:
    "border-[color:var(--color-ink)] bg-[color:var(--color-surface)] text-[color:var(--color-ink)]",
  role_next_level:
    "border-[color:var(--color-brand)] bg-[color:var(--color-brand-tint)] text-[color:var(--color-brand-strong)]",
};

export function ReasonChip({
  reason,
  label,
}: {
  reason: GrowthReason;
  label: string;
}) {
  return (
    <span
      className={
        "rounded-[var(--radius-pill)] border px-2.5 py-0.5 text-[0.62rem] uppercase tracking-[0.18em] " +
        PALETTE[reason]
      }
    >
      {label}
    </span>
  );
}
