import { setRequestLocale } from "next-intl/server";
import { Printer } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { DashboardMasthead } from "@/components/layout/DashboardMasthead";
import { verifyAdmin } from "@/lib/auth/dal";
import { outreachOverview, outreachTown } from "@/lib/admin/outreach";
import { TownUpdateButton } from "@/components/feature/admin/TownUpdateButton";
import { GAP_LABELS, type GapKey } from "@/lib/seeker/profile-gaps";
import { formatDateZA } from "@/lib/utils";

/**
 * 2026-12-09: Town outreach. One town at a time: is the pool fit to
 * show an employer, who still needs help finishing their profile, the
 * one follow-up for that town, and the leaflet to leave behind.
 */

const GAP_SHORT: Record<GapKey, string> = {
  photo: "Photo",
  summary: "Summary",
  skills: "Skills",
  city: "Town",
};

export default async function OutreachPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ town?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  await verifyAdmin();

  const sp = await searchParams;
  const slug = /^[a-z0-9-]{1,80}$/.test(sp.town ?? "") ? sp.town! : null;
  const [overview, town] = await Promise.all([
    outreachOverview(),
    slug ? outreachTown(slug) : Promise.resolve(null),
  ]);

  return (
    <DashboardMasthead
      role="admin"
      pageEyebrow="Growth"
      pageTitle="Town outreach"
      pageSubtitle="Before you walk into a business: see whether a town's profiles are fit to show, help people finish them, and print the leaflet to leave behind."
    >
      <section aria-labelledby="towns-h" className="mb-10">
        <h2 id="towns-h" className="font-display text-xl">
          Pick a town
        </h2>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[color:var(--color-ink-soft)]">
          &ldquo;Ready&rdquo; means a profile has a photo, a short summary, at least three skills
          and a town: the things an employer reads first. Everything else counts as thin.
        </p>

        {overview.towns.length === 0 ? (
          <p className="mt-4 rounded-[var(--radius-md)] border border-dashed border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] p-6 text-sm text-[color:var(--color-ink-soft)]">
            No seeker has set a town yet.
          </p>
        ) : (
          <div className="mt-4 overflow-hidden rounded-[var(--radius-md)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)]">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b-2 border-[color:var(--color-ink)] text-left text-[0.7rem] uppercase tracking-[0.18em] text-[color:var(--color-ink-soft)]">
                  <th className="px-4 py-3 font-normal">Town</th>
                  <th className="px-4 py-3 text-right font-normal">People</th>
                  <th className="px-4 py-3 text-right font-normal">Ready</th>
                  <th className="px-4 py-3 text-right font-normal">Thin</th>
                </tr>
              </thead>
              <tbody>
                {overview.towns.map((t) => (
                  <tr
                    key={t.citySlug}
                    className={
                      "border-t border-[color:var(--color-hairline)] " +
                      (t.citySlug === slug ? "bg-[color:var(--color-brand-tint)]" : "")
                    }
                  >
                    <td className="px-4 py-2.5">
                      <Link
                        href={`/admin/outreach?town=${t.citySlug}` as never}
                        aria-current={t.citySlug === slug ? "true" : undefined}
                        className="inline-flex min-h-11 items-center font-display text-base hover:underline"
                      >
                        {t.cityLabel}
                      </Link>
                      {t.provinceLabel && (
                        <span className="ml-2 text-xs text-[color:var(--color-ink-soft)]">
                          {t.provinceLabel}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular">{t.people}</td>
                    <td className="px-4 py-2.5 text-right tabular text-[color:var(--color-employed)]">
                      {t.ready}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular">{t.thin}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {overview.unplaced > 0 && (
          <p className="mt-3 text-xs text-[color:var(--color-ink-soft)]">
            {overview.unplaced} {overview.unplaced === 1 ? "person has" : "people have"} no town
            set, or a town that is not in the list, and cannot be counted here.
          </p>
        )}
      </section>

      {slug && !town && (
        <p className="rounded-[var(--radius-md)] border border-dashed border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] p-6 text-sm text-[color:var(--color-ink-soft)]">
          Nobody on Sebenza has set that town yet.
        </p>
      )}

      {town && (
        <section aria-labelledby="town-h">
          <div className="border-t-2 border-[color:var(--color-ink)] pt-6">
            <p className="text-[0.7rem] uppercase tracking-[0.24em] text-[color:var(--color-brand-strong)]">
              {town.provinceLabel ?? "Town"}
            </p>
            <h2 id="town-h" className="mt-1 font-display text-3xl leading-tight">
              {town.cityLabel}
            </h2>
          </div>

          <dl className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="People" value={town.people} />
            <Stat label="Employers can find" value={town.searchable} sub="Switched on searchability" />
            <Stat label="Ready to show" value={town.ready} tone="good" />
            <Stat label="Thin" value={town.thin} sub="Missing the basics" />
          </dl>

          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-[color:var(--color-ink)]">
            {verdict(town.ready, town.people, town.cityLabel)}
          </p>

          {town.professions.length > 0 && (
            <p className="mt-2 max-w-2xl text-sm text-[color:var(--color-ink-soft)]">
              Most common work: {town.professions.map((p) => `${p.label} (${p.count})`).join(", ")}.
              Approach the businesses that hire these.
            </p>
          )}

          <div className="mt-8 grid gap-4 md:grid-cols-2">
            <div className="rounded-[var(--radius-md)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] p-5">
              <h3 className="font-display text-lg">1. Get the profiles finished</h3>
              <p className="mt-1 mb-4 text-sm leading-relaxed text-[color:var(--color-ink-soft)]">
                Tells the people below that employers in {town.cityLabel} are being invited, and
                what each of them is missing. Once per person, ever.
              </p>
              <TownUpdateButton
                citySlug={town.citySlug}
                town={town.cityLabel}
                reach={town.updateReach}
              />
            </div>
            <div className="rounded-[var(--radius-md)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] p-5">
              <h3 className="font-display text-lg">2. Leave a leaflet behind</h3>
              <p className="mt-1 mb-4 text-sm leading-relaxed text-[color:var(--color-ink-soft)]">
                One printed page with today&rsquo;s numbers for {town.cityLabel} and a QR code.
                Sign-ups from the code show as &ldquo;In-person visit (leaflet)&rdquo; on the
                Overview page.
              </p>
              <a
                href={`/${locale}/admin/outreach/leaflet?town=${town.citySlug}`}
                target="_blank"
                rel="noopener"
                className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-pill)] border-2 border-[color:var(--color-ink)] px-5 text-sm font-medium text-[color:var(--color-ink)] hover:bg-[color:var(--color-ink)] hover:text-[color:var(--color-paper)]"
              >
                <Printer className="size-4" aria-hidden="true" />
                Open the leaflet
              </a>
            </div>
          </div>

          <h3 className="mt-10 font-display text-xl">
            Who still needs help ({town.thinRows.length})
          </h3>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[color:var(--color-ink-soft)]">
            Bring this list to a profile day. The people missing the most are first.
          </p>

          {town.thinRows.length === 0 ? (
            <p className="mt-4 rounded-[var(--radius-md)] border border-dashed border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] p-6 text-sm text-[color:var(--color-ink-soft)]">
              Every profile in {town.cityLabel} has the basics.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-[color:var(--color-hairline)] overflow-hidden rounded-[var(--radius-md)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)]">
              {town.thinRows.map((r) => (
                <li
                  key={r.userId}
                  className="grid gap-x-6 gap-y-2 px-4 py-3 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1.6fr)_auto] md:items-center"
                >
                  <div className="min-w-0">
                    <Link
                      href={`/admin/users/${r.userId}` as never}
                      className="font-display text-base hover:underline"
                    >
                      {r.displayName}
                    </Link>
                    <div className="truncate text-xs text-[color:var(--color-ink-soft)]">
                      {r.profession || "No work type set"} · {r.completeness}% complete
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-[color:var(--color-ink-soft)]">Missing:</span>
                    {r.gaps.map((g) => (
                      <span
                        key={g}
                        title={GAP_LABELS[g]}
                        className="rounded-[var(--radius-pill)] border border-[color:var(--color-ink)]/25 px-2 py-0.5 text-[0.7rem] text-[color:var(--color-ink)]"
                      >
                        {GAP_SHORT[g]}
                      </span>
                    ))}
                  </div>
                  <div className="text-xs text-[color:var(--color-ink-soft)] md:text-right">
                    {!r.emailVerified
                      ? "Email not confirmed"
                      : r.followupSentAt
                        ? `Follow-up sent ${formatDateZA(r.followupSentAt)}`
                        : "No follow-up yet"}
                    <div>Joined {formatDateZA(r.memberSince)}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </DashboardMasthead>
  );
}

/** A plain-language read of the numbers, so the page says what to do. */
function verdict(ready: number, people: number, town: string): string {
  if (people < 10) {
    return `${town} has too few people to approach employers yet. Grow the pool first.`;
  }
  const share = ready / people;
  if (share >= 0.5) {
    return `${town} is fit to show: most profiles have the basics. Go and see employers.`;
  }
  if (ready >= 15) {
    return `${town} is borderline: ${ready} profiles are ready, enough for a first conversation, but most are still thin.`;
  }
  return `Not yet. An employer searching ${town} today would mostly see empty profiles: only ${ready} of ${people} have the basics. Get profiles finished before you visit.`;
}

function Stat({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: number;
  sub?: string;
  tone?: "good";
}) {
  return (
    <div className="rounded-[var(--radius-md)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] p-4">
      <dt className="text-[0.66rem] uppercase tracking-[0.2em] text-[color:var(--color-ink-soft)]">
        {label}
      </dt>
      <dd
        className={
          "mt-1.5 font-display tabular text-2xl leading-none " +
          (tone === "good" ? "text-[color:var(--color-employed)]" : "text-[color:var(--color-ink)]")
        }
      >
        {value}
      </dd>
      {sub && <div className="mt-1.5 text-[0.68rem] text-[color:var(--color-ink-soft)]">{sub}</div>}
    </div>
  );
}
