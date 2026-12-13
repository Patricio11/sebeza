import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { SAChevron } from "@/components/ui/SAChevron";
import { VerificationBadge } from "@/components/ui/VerificationBadge";
import { TalentRosterItem } from "@/components/ui/TalentRosterItem";
import { SkillRequirementChips } from "@/components/ui/SkillRequirementChips";
import { ShortlistAnswer } from "@/components/feature/shortlist/ShortlistAnswer";
import { Link } from "@/i18n/navigation";
import { getSetting } from "@/lib/admin/settings";
import { getSharedShortlist } from "@/lib/vacancy/shares";
import { formatDateZA } from "@/lib/utils";
import type { VerificationStatus } from "@/lib/mock/types";
import { ArrowUpRight, Briefcase, GraduationCap, Lock, MapPin } from "lucide-react";

/**
 * A shortlist link (2026-12-13): the page a recruiter or employer sends
 * to the people making the hiring decision. Reached only by its
 * unguessable token, never indexed, never in the sitemap.
 *
 * Everything renders through `getSharedShortlist`, which serves each
 * person's PUBLIC profile and nothing more. Unknown, expired, switched
 * off and closed all show the same calm panel.
 */

interface Props {
  params: Promise<{ locale: string; token: string }>;
}

export const metadata: Metadata = {
  title: "Shortlist",
  robots: { index: false, follow: false },
  // The address is the key: do not hand it to any site a reader
  // clicks through to.
  referrer: "no-referrer",
};

export default async function ShortlistPage({ params }: Props) {
  const { locale, token } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("shortlist");
  const tc = await getTranslations("common");

  const shortlist = await getSharedShortlist(token);

  if (!shortlist) {
    return (
      <>
        <SiteHeader />
        <main id="main" className="bg-[color:var(--color-paper)]">
          <div className="mx-auto grid max-w-[1320px] grid-cols-[minmax(0,880px)] px-5 py-16 md:px-10 md:py-24">
            <div className="flex items-center gap-2 text-[0.7rem] uppercase tracking-[0.24em] text-[color:var(--color-brand-strong)]">
              <SAChevron variant="mark" className="size-3" />
              {t("unavailableEyebrow")}
            </div>
            <h1 className="mt-3 font-display text-4xl leading-tight">
              {t("unavailableTitle")}
            </h1>
            <p className="mt-4 max-w-xl leading-relaxed text-[color:var(--color-ink-soft)]">
              {t("unavailableBody")}
            </p>
            <Link
              href="/employers"
              className="mt-8 inline-flex items-center gap-2 justify-self-start rounded-[var(--radius-pill)] border border-[color:var(--color-ink)] bg-[color:var(--color-ink)] px-6 py-3 text-sm font-medium text-[color:var(--color-surface)] shadow-press transition-transform hover:-translate-y-0.5"
            >
              {t("unavailableCta")}
              <ArrowUpRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
        </main>
        <SiteFooter />
      </>
    );
  }

  const verificationVisible = await getSetting<boolean>(
    "feature_flag_verification_badges_visible",
  );
  const count = shortlist.candidates.length;

  return (
    <>
      <SiteHeader />
      <main id="main" className="bg-[color:var(--color-paper)]">
        <header className="border-b-2 border-[color:var(--color-ink)] bg-[color:var(--color-surface)]">
          <div className="mx-auto grid max-w-[1320px] grid-cols-[minmax(0,880px)] px-5 py-10 md:px-10 md:py-16">
            <div className="flex items-center gap-2 text-[0.7rem] uppercase tracking-[0.24em] text-[color:var(--color-brand-strong)]">
              <SAChevron variant="mark" className="size-3" />
              {t("eyebrow")}
            </div>
            <h1 className="mt-3 font-display text-4xl leading-[1.05] tracking-[-0.015em] md:text-6xl">
              {shortlist.vacancyTitle}
            </h1>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <span className="text-[color:var(--color-ink-soft)]">
                {t("sentBy")}
              </span>
              <span className="font-medium text-[color:var(--color-ink)]">
                {shortlist.orgName}
              </span>
              <VerificationBadge
                state={shortlist.orgVerification as VerificationStatus}
              />
            </div>
            <ul className="mt-6 flex flex-wrap gap-2">
              <Fact icon={<Briefcase className="size-3.5" aria-hidden="true" />}>
                {shortlist.professionLabel}
              </Fact>
              {shortlist.locationLabel && (
                <Fact icon={<MapPin className="size-3.5" aria-hidden="true" />}>
                  {shortlist.locationLabel}
                </Fact>
              )}
              {shortlist.seniority && (
                <Fact
                  icon={<GraduationCap className="size-3.5" aria-hidden="true" />}
                >
                  {shortlist.seniority}
                </Fact>
              )}
            </ul>
            {shortlist.skillRequirements.length > 0 && (
              <div className="mt-5">
                <p className="text-[0.7rem] uppercase tracking-[0.22em] text-[color:var(--color-ink-soft)]">
                  {t("skillsHeading")}
                </p>
                <SkillRequirementChips
                  className="mt-2"
                  requirements={shortlist.skillRequirements}
                  anyOneLabel={tc("skillsAnyOne")}
                />
              </div>
            )}
          </div>
        </header>

        <div className="mx-auto grid max-w-[1320px] grid-cols-[minmax(0,880px)] gap-10 px-5 py-10 md:px-10 md:py-14">
          {shortlist.note && (
            <section aria-labelledby="note-h">
              <h2
                id="note-h"
                className="text-[0.7rem] uppercase tracking-[0.22em] text-[color:var(--color-ink-soft)]"
              >
                {t("noteHeading", { org: shortlist.orgName })}
              </h2>
              <p className="mt-2 max-w-2xl whitespace-pre-line border-l-2 border-[color:var(--color-brand)] pl-4 leading-relaxed text-[color:var(--color-ink)]">
                {shortlist.note}
              </p>
            </section>
          )}

          <section aria-labelledby="people-h">
            <h2
              id="people-h"
              className="border-b-2 border-[color:var(--color-ink)] pb-3 font-display text-2xl"
            >
              {t("peopleHeading", { count })}
            </h2>
            {count === 0 ? (
              <p className="mt-5 text-[color:var(--color-ink-soft)]">
                {t("empty", { org: shortlist.orgName })}
              </p>
            ) : (
              <ol>
                {shortlist.candidates.map((c) => (
                  <li key={c.invitationId}>
                    <TalentRosterItem
                      profile={c.profile}
                      locale={locale}
                      verificationVisible={verificationVisible}
                      className="pb-4"
                    />
                    <div className="flex flex-col gap-3 border-b-2 border-[color:var(--color-ink)] pb-5 md:pl-[4.5rem]">
                      {c.senderNote && (
                        <p className="max-w-2xl text-sm text-[color:var(--color-ink)]">
                          <span className="text-[0.65rem] uppercase tracking-[0.18em] text-[color:var(--color-ink-soft)]">
                            {t("senderNote", { org: shortlist.orgName })}
                          </span>{" "}
                          {c.senderNote}
                        </p>
                      )}
                      <ShortlistAnswer
                        token={token}
                        invitationId={c.invitationId}
                        initial={c.response}
                        orgName={shortlist.orgName}
                        personName={c.profile.displayName}
                      />
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section
            aria-labelledby="privacy-h"
            className="rounded-[var(--radius-md)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] p-5 md:p-6"
          >
            <h2
              id="privacy-h"
              className="flex items-center gap-2 text-[0.7rem] uppercase tracking-[0.22em] text-[color:var(--color-ink)]"
            >
              <Lock className="size-3.5" aria-hidden="true" />
              {t("privacyHeading")}
            </h2>
            <ul className="mt-3 max-w-2xl list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[color:var(--color-ink-soft)]">
              <li>{t("privacy1")}</li>
              <li>{t("privacy2")}</li>
              <li>{t("privacy3", { org: shortlist.orgName })}</li>
              <li>
                {t("expires", { date: formatDateZA(shortlist.expiresAt) })}
              </li>
            </ul>
          </section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

function Fact({
  icon,
  children,
}: {
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <li className="inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] border border-[color:var(--color-hairline)] bg-[color:var(--color-paper)] px-3 py-1 text-xs text-[color:var(--color-ink)]">
      {icon}
      {children}
    </li>
  );
}
