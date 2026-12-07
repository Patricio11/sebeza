import { ArrowRight, ArrowUpRight } from "lucide-react";

import { SAChevron } from "@/components/ui/SAChevron";
import { Link } from "@/i18n/navigation";

/**
 * Shared presentational pieces of the public talent directory
 * (`/talent`, `/talent/in/<town>`, `/talent/<profession>`). Server
 * components, no client JS.
 */

export function DirectoryEyebrow({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 text-[0.7rem] uppercase tracking-[0.24em] text-[color:var(--color-brand-strong)]">
      <SAChevron variant="mark" className="size-3" />
      {children}
    </div>
  );
}

export function DirectoryHeading({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="font-display text-2xl leading-tight tracking-[-0.01em] md:text-3xl">
      {children}
    </h2>
  );
}

export interface CountLink {
  key: string;
  href: string;
  name: string;
  note?: string | null;
  /** Already formatted, e.g. "12 people". */
  count: string;
}

/** Ruled list of links, each with its head count on the right. */
export function CountLinkList({
  rows,
  columns = 1,
}: {
  rows: CountLink[];
  columns?: 1 | 2;
}) {
  return (
    <ul
      className={
        "border-t-2 border-[color:var(--color-ink)] " +
        (columns === 2 ? "md:grid md:grid-cols-2 md:gap-x-10" : "")
      }
    >
      {rows.map((r) => (
        <li key={r.key} className="border-b border-[color:var(--color-hairline)]">
          <Link
            href={r.href as never}
            className="group flex min-h-12 items-baseline justify-between gap-4 py-3"
          >
            <span className="min-w-0">
              <span className="font-display text-lg text-[color:var(--color-ink)] group-hover:text-[color:var(--color-brand-strong)]">
                {r.name}
              </span>
              {r.note && (
                <span className="ml-2 text-xs text-[color:var(--color-ink-soft)]">
                  {r.note}
                </span>
              )}
            </span>
            <span className="shrink-0 text-sm tabular text-[color:var(--color-brand-strong)]">
              {r.count}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * The two doors at the foot of every directory page: one for the
 * person hiring, one for the person who does this work or lives in
 * this town and landed here looking for a job.
 */
export function AudienceDoors({
  employer,
  seeker,
}: {
  employer: { title: string; body: string; cta: string };
  seeker: { title: string; body: string; cta: string };
}) {
  return (
    <div className="grid gap-px overflow-hidden rounded-[var(--radius-lg)] border border-[color:var(--color-hairline)] bg-[color:var(--color-hairline)] md:grid-cols-2">
      <div className="bg-[color:var(--color-ink)] p-7 text-[color:var(--color-paper)] md:p-8">
        <h2 className="font-display text-2xl leading-tight">{employer.title}</h2>
        <p className="mt-2 text-sm leading-relaxed text-[color:var(--color-paper)]/80">
          {employer.body}
        </p>
        <Link
          href="/sign-up/employer"
          className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-pill)] bg-[color:var(--color-accent)] px-5 py-2.5 text-sm font-medium text-[color:var(--color-ink)] transition-transform hover:-translate-y-0.5"
        >
          {employer.cta}
          <ArrowUpRight className="size-4" aria-hidden="true" />
        </Link>
      </div>
      <div className="bg-[color:var(--color-surface)] p-7 md:p-8">
        <h2 className="font-display text-2xl leading-tight text-[color:var(--color-ink)]">
          {seeker.title}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[color:var(--color-ink-soft)]">
          {seeker.body}
        </p>
        <Link
          href="/sign-up/seeker"
          className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-pill)] border-2 border-[color:var(--color-ink)] px-5 py-2.5 text-sm font-medium text-[color:var(--color-ink)] transition-colors hover:bg-[color:var(--color-ink)] hover:text-[color:var(--color-surface)]"
        >
          {seeker.cta}
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}

export function SeeAllLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href as never}
      className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-pill)] border border-[color:var(--color-ink)] bg-[color:var(--color-ink)] px-6 py-3 text-sm font-medium text-[color:var(--color-surface)] shadow-press transition-transform hover:-translate-y-0.5"
    >
      {children}
      <ArrowRight className="size-4" aria-hidden="true" />
    </Link>
  );
}
