import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { LocaleSwitcher } from "@/components/feature/LocaleSwitcher";
import { SAChevron } from "@/components/ui/SAChevron";
import { SebenzaLogo } from "@/components/ui/SebenzaLogo";
import { SOCIAL_LINKS, SUPPORT_EMAIL } from "@/lib/seo";

/**
 * Editorial multi-column footer. Carries the same flag stripe at its top edge
 * that the SiteHeader does, with a faint chevron motif anchoring the wordmark
 * column on the right. A national platform reads its credits like a public
 * document.
 */
export function SiteFooter() {
  const t = useTranslations("landing.footer");
  const tMeta = useTranslations("meta");
  const tNav = useTranslations("nav");
  const tTrust = useTranslations("landing.finalCta");

  return (
    <footer className="relative mt-32 overflow-hidden bg-[color:var(--color-ink)] text-[color:var(--color-paper)]">
      {/* Flag stripe at the very top, matching the header */}
      <div aria-hidden="true" className="flex h-[3px] w-full">
        <div className="flex-[3] bg-[color:var(--color-brand)]" />
        <div className="flex-[2] bg-[color:var(--color-accent)]" />
        <div className="flex-[1] bg-[color:var(--color-danger)]" />
      </div>

      {/* Faint chevron watermark in the corner */}
      <SAChevron
        variant="signature"
        className="pointer-events-none absolute -right-24 -top-12 size-[420px] opacity-[0.08]"
      />

      <div className="relative mx-auto max-w-[1320px] px-5 py-16 md:px-10 md:py-20">
        <div className="grid grid-cols-2 gap-x-8 gap-y-12 md:grid-cols-12">
          {/* Brand column */}
          <div className="col-span-2 md:col-span-5">
            <Link
              href="/"
              aria-label="Sebenza, home"
              className="inline-flex items-center rounded-sm focus-visible:outline-none"
            >
              <SebenzaLogo tone="light" width={170} />
            </Link>
            <p className="mt-5 max-w-md text-[color:var(--color-paper)]/75">
              {tMeta("description")}
            </p>

            {/* Trust strip */}
            <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-[0.7rem] uppercase tracking-[0.22em] text-[color:var(--color-paper)]/60">
              <li>{tTrust("trust1")}</li>
              <li aria-hidden="true" className="text-[color:var(--color-paper)]/30">
                ·
              </li>
              <li>{tTrust("trust2")}</li>
              <li aria-hidden="true" className="text-[color:var(--color-paper)]/30">
                ·
              </li>
              <li>{tTrust("trust3")}</li>
              <li aria-hidden="true" className="text-[color:var(--color-paper)]/30">
                ·
              </li>
              <li>{tTrust("trust4")}</li>
            </ul>
          </div>

          {/* Privacy & legal */}
          <FooterColumn heading={t("privacy")}>
            <FooterLink href="/privacy">{t("privacy")}</FooterLink>
            <FooterLink href="/paia">{t("paia")}</FooterLink>
            <FooterLink href="/terms">{t("terms")}</FooterLink>
            <FooterLink href="/accessibility">{t("accessibility")}</FooterLink>
          </FooterColumn>

          {/* Platform */}
          <FooterColumn heading={t("platform")}>
            <FooterLink href="/marketing">{tNav("howItWorks")}</FooterLink>
            <FooterLink href="/search">{tNav("findTalent")}</FooterLink>
            {/* A logged-out seeker belongs at sign-up, not at the
                /dashboard sign-in wall the old link sent them to. */}
            <FooterLink href="/sign-up/seeker">{t("forSeekers")}</FooterLink>
            <FooterLink href="/employers">{t("forEmployers")}</FooterLink>
            <FooterLink href="/recruiters">{t("forRecruiters")}</FooterLink>
            <FooterLink href="/talent">{t("talentDirectory")}</FooterLink>
            <FooterLink href="/insights">{tNav("insights")}</FooterLink>
          </FooterColumn>

          {/* Contact: one real inbox plus only the social profiles that
              exist (SOCIAL_LINKS in lib/seo). */}
          <div className="col-span-2 md:col-span-3">
            <h2 className="text-[0.72rem] uppercase tracking-[0.24em] text-[color:var(--color-accent)]">
              {t("contact")}
            </h2>
            <ul className="mt-4 space-y-2.5 text-sm text-[color:var(--color-paper)]/80">
              <li>
                <a
                  href={`mailto:${SUPPORT_EMAIL}`}
                  className="rounded-sm break-all transition-colors hover:text-[color:var(--color-accent)] hover:underline"
                >
                  {SUPPORT_EMAIL}
                </a>
              </li>
              <li>
                <FooterLink href="/contact">{t("contactPage")}</FooterLink>
              </li>
              {SOCIAL_LINKS.map((s) => (
                <li key={s.name}>
                  <a
                    href={s.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-sm transition-colors hover:text-[color:var(--color-accent)] hover:underline"
                  >
                    {s.name}
                    <span aria-hidden="true"> ↗</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Language */}
          <div className="col-span-2 md:col-span-12">
            <h2 className="text-[0.72rem] uppercase tracking-[0.24em] text-[color:var(--color-accent)]">
              {t("language")}
            </h2>
            <div className="mt-4 flex flex-col gap-4 md:flex-row md:items-center md:gap-8">
              <LocaleSwitcher />
              <p className="max-w-xl text-[0.72rem] leading-snug text-[color:var(--color-paper)]/60">
                {t("languageNote")}
              </p>
            </div>
          </div>
        </div>

        {/* Bottom band */}
        <div className="mt-16 flex flex-wrap items-center justify-between gap-3 border-t border-[color:var(--color-paper)]/15 pt-6 text-xs text-[color:var(--color-paper)]/60">
          {/* © + name + year  the copyright-notice formula. The year is
              computed server-side so the notice never goes stale. */}
          <span>{t("rights", { year: new Date().getFullYear() })}</span>
          <span className="font-display italic">
            {t("signoff")}
          </span>
        </div>
      </div>
    </footer>
  );
}

function FooterColumn({
  heading,
  children,
}: {
  heading: string;
  children: React.ReactNode;
}) {
  return (
    <div className="col-span-1 md:col-span-2">
      <h2 className="text-[0.72rem] uppercase tracking-[0.24em] text-[color:var(--color-accent)]">
        {heading}
      </h2>
      <ul className="mt-4 space-y-2.5 text-sm text-[color:var(--color-paper)]/80">
        {Array.isArray(children) ? (
          children.map((child, i) => <li key={i}>{child}</li>)
        ) : (
          <li>{children}</li>
        )}
      </ul>
    </div>
  );
}

function FooterLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="rounded-sm transition-colors hover:text-[color:var(--color-accent)] hover:underline"
    >
      {children}
    </Link>
  );
}
