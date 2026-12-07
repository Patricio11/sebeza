import { signupSourceSummary } from "@/db/queries/signup-sources";

/**
 * Admin overview: where recent sign-ups came from and which towns they
 * are in. Counts only. Answers "why is everyone from one town?" without
 * anyone having to query the database.
 */
export async function SignupSourcesCard() {
  const s = await signupSourceSummary(90);
  const max = Math.max(1, ...s.channels.map((c) => c.seekers + c.employers));
  const maxTown = Math.max(1, ...s.towns.map((t) => t.seekers));

  return (
    <section
      aria-labelledby="signup-sources-h"
      className="mt-10 rounded-[var(--radius-md)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] p-6"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b-2 border-[color:var(--color-ink)] pb-2">
        <h2 id="signup-sources-h" className="font-display text-xl">
          Where sign-ups come from
        </h2>
        <span className="text-xs tabular text-[color:var(--color-ink-soft)]">
          {s.total} new accounts · last {s.days} days
        </span>
      </div>
      {s.total === 0 ? (
        <p className="mt-4 text-sm text-[color:var(--color-ink-soft)]">
          No new accounts in this period.
        </p>
      ) : (
        <div className="mt-5 grid gap-8 md:grid-cols-2">
          <div>
            <h3 className="text-[0.7rem] uppercase tracking-[0.22em] text-[color:var(--color-ink-soft)]">
              By channel
            </h3>
            <ul className="mt-3 space-y-2.5">
              {s.channels.map((c) => {
                const n = c.seekers + c.employers;
                return (
                  <li key={c.channel} className="text-sm">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 truncate">{c.channel}</span>
                      <span className="shrink-0 tabular text-[color:var(--color-ink-soft)]">
                        {c.seekers} seeker{c.seekers === 1 ? "" : "s"}
                        {c.employers > 0
                          ? ` · ${c.employers} employer${c.employers === 1 ? "" : "s"}`
                          : ""}
                      </span>
                    </div>
                    <div
                      aria-hidden="true"
                      className="mt-1 h-1.5 rounded-full bg-[color:var(--color-surface-sunk)]"
                    >
                      <div
                        className="h-1.5 rounded-full bg-[color:var(--color-brand)]"
                        style={{ width: `${Math.max(3, (n / max) * 100)}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 text-xs text-[color:var(--color-ink-soft)]">
              &ldquo;Not recorded&rdquo; covers accounts made before 7 December
              2026, when this started. Only the referring site&rsquo;s name and
              the tags on a shared link are kept, never a full address.
            </p>
          </div>
          <div>
            <h3 className="text-[0.7rem] uppercase tracking-[0.22em] text-[color:var(--color-ink-soft)]">
              Seekers by town
            </h3>
            <ul className="mt-3 space-y-2.5">
              {s.towns.map((t) => (
                <li key={t.town} className="text-sm">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 truncate">{t.town}</span>
                    <span className="shrink-0 tabular text-[color:var(--color-ink-soft)]">
                      {t.seekers}
                    </span>
                  </div>
                  <div
                    aria-hidden="true"
                    className="mt-1 h-1.5 rounded-full bg-[color:var(--color-surface-sunk)]"
                  >
                    <div
                      className="h-1.5 rounded-full bg-[color:var(--color-accent)]"
                      style={{ width: `${Math.max(3, (t.seekers / maxTown) * 100)}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
            {s.sharedFrom.length > 0 && (
              <>
                <h3 className="mt-7 text-[0.7rem] uppercase tracking-[0.22em] text-[color:var(--color-ink-soft)]">
                  Joined from a seeker&rsquo;s share link, by the sharer&rsquo;s town
                </h3>
                <ul className="mt-3 space-y-1.5 text-sm">
                  {s.sharedFrom.map((f) => (
                    <li
                      key={f.town}
                      className="flex items-baseline justify-between gap-3"
                    >
                      <span className="min-w-0 truncate">{f.town}</span>
                      <span className="shrink-0 tabular text-[color:var(--color-ink-soft)]">
                        {f.signups}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
