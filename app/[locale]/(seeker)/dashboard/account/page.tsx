import { setRequestLocale, getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { DashboardMasthead } from "@/components/layout/DashboardMasthead";
import { TextField } from "@/components/ui/FormField";
import { Button } from "@/components/ui/Button";
import { Link } from "@/i18n/navigation";
import { getMyProfile } from "@/lib/profile/me";
import { verifyRole } from "@/lib/auth/dal";
import { ShieldCheck } from "lucide-react";
import { SignOutButton } from "@/components/feature/auth/SignOutButton";
import { TwoFactorAccountPanel } from "@/components/feature/auth/TwoFactorAccountPanel";
import { NotificationPrefsPanel } from "@/components/feature/notifications/NotificationPrefsPanel";
import { PushOptIn } from "@/components/feature/notifications/PushOptIn";
import { getMyNotificationPrefs } from "@/lib/notifications/query";
import type { NotificationKind } from "@/lib/notifications/catalog";
import { getSetting } from "@/lib/admin/settings";
import { HelpLink } from "@/components/feature/help/HelpLink";
import { DataSaverPreference } from "@/components/feature/account/DataSaverPreference";
import { PhoneChannelPanel } from "@/components/feature/account/PhoneChannelPanel";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { appUser as appUserTable } from "@/db/schema";

export default async function AccountPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const session = await verifyRole("seeker");
  const me = await getMyProfile();
  if (!me) redirect("/sign-in?next=/dashboard/account");
  const t = await getTranslations("seekerDash.account");
  const prefs = await getMyNotificationPrefs();
  const emailChannelEnabled = await getSetting<boolean>("feature_flag_email_notifications");
  const pushChannelEnabled = await getSetting<boolean>("feature_flag_web_push");

  // Phase 11.4.3 + 11.4.4  account-row reads for the new preference
  // surfaces. dataSaverMode flag drives bandwidth downgrades; the SMS /
  // WhatsApp channel reads gate the phone-channel panel + read the
  // admin platform flags.
  const db = getDb();
  const accountRow = await db
    .select({
      dataSaverMode: appUserTable.dataSaverMode,
      phoneE164Enc: appUserTable.phoneE164Enc,
      phoneVerifiedAt: appUserTable.phoneVerifiedAt,
      smsChannelEnabled: appUserTable.smsChannelEnabled,
      whatsappChannelEnabled: appUserTable.whatsappChannelEnabled,
    })
    .from(appUserTable)
    .where(eq(appUserTable.id, session.id))
    .limit(1);
  const account = accountRow[0] ?? {
    dataSaverMode: false,
    phoneE164Enc: null,
    phoneVerifiedAt: null,
    smsChannelEnabled: false,
    whatsappChannelEnabled: false,
  };
  const smsChannelEnabled = await getSetting<boolean>(
    "feature_flag_sms_channel_enabled",
  );
  const whatsappChannelEnabled = await getSetting<boolean>(
    "feature_flag_whatsapp_channel_enabled",
  );

  // This list was written in Phase 7, before vacancy invitations existed,
  // and never grew with the catalog: the invitation kinds have been
  // firing at seekers with no way to manage them. Phase 35 makes that
  // untenable, because `vacancy.invite` is one of the two kinds that now
  // push to a phone by default, and "you can turn off the whole device"
  // is not a substitute for "you can turn off this one thing".
  //
  // Invitations lead, because they are the ones people act on.
  const SEEKER_NOTIFICATION_KINDS: NotificationKind[] = [
    "vacancy.invite",
    "vacancy.invite.followup",
    "vacancy.invite.expired",
    "vacancy.outcome.other-hired",
    "vacancy.outcome.closed",
    "vacancy.share.sent",
    "interview.scheduled",
    "interview.cancelled",
    "interview.reminder",
    "profile.completeness.nudge",
    "profile.completeness.followup",
    "employer.opened_vacancy.in_your_pool",
    "contact.revealed",
    "document.downloaded",
    "placement.confirmed",
    "employment.verification.outcome",
    "qualification.verified",
    "qualification.rejected",
    "profile.viewed",
    "status.stale.warning",
    "consent.searchability.paused",
    "account.suspended",
    "account.restored",
  ];

  return (
    <DashboardMasthead
      role="seeker"
      pageEyebrow="Account"
      pageTitle={t("title")}
      pageSubtitle={t("subtitle")}
      pageActions={<SignOutButton label={t("signOut")} />}
    >
      {/* Phase 10.2  help deep-links (D6). */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <HelpLink role="seeker" slug="two-factor-authentication-setup" label="Enable 2FA" />
        <HelpLink role="seeker" slug="resetting-your-password" label="Reset your password" />
        <HelpLink role="seeker" slug="managing-notification-preferences" label="Notifications guide" />
        <HelpLink role="seeker" slug="data-saver-mode" label="Data saver mode" />
        <HelpLink role="seeker" slug="sms-and-whatsapp-notifications" label="SMS &amp; WhatsApp" />
      </div>

      <div className="grid gap-10 md:grid-cols-2">
        <section aria-labelledby="email-h">
          <h2
            id="email-h"
            className="mb-4 border-b-2 border-[color:var(--color-ink)] pb-2 font-display text-xl"
          >
            {t("email")} & {t("password")}
          </h2>
          <div className="space-y-5">
            <TextField
              id="email"
              label={t("email")}
              value={session.email}
              type="email"
              autoComplete="email"
              readOnly
              disabled
              hint="Email is locked once verified. Contact support to change."
            />
            <div>
              <div className="text-[0.72rem] uppercase tracking-[0.22em] text-[color:var(--color-ink)]">
                {t("password")}
              </div>
              <p className="mt-1 text-sm text-[color:var(--color-ink-soft)]">
                Use{" "}
                <Link
                  href="/forgot-password"
                  className="text-[color:var(--color-brand)] underline"
                >
                  Forgot password
                </Link>{" "}
                to reset via email. Changing it from inside your account is coming
                soon.
              </p>
              <Button variant="secondary" size="sm" className="mt-3" disabled>
                {t("changePassword")} <span className="ml-2 text-[0.62rem] uppercase tracking-[0.18em]">Soon</span>
              </Button>
            </div>
          </div>
        </section>

        <section aria-labelledby="2fa-h">
          <h2
            id="2fa-h"
            className="mb-4 border-b-2 border-[color:var(--color-ink)] pb-2 font-display text-xl"
          >
            {t("twoFactor")}
          </h2>
          <TwoFactorAccountPanel
            enabled={Boolean(session.twoFactorEnabled)}
            enforced={false}
          />
          <p className="mt-2 text-xs text-[color:var(--color-ink-soft)]">
            {t("twoFactorOptionalSeeker")}
          </p>
        </section>

        <section
          aria-labelledby="notif-prefs-h"
          className="md:col-span-2"
        >
          <h2
            id="notif-prefs-h"
            className="mb-4 border-b-2 border-[color:var(--color-ink)] pb-2 font-display text-xl"
          >
            Notification preferences
          </h2>
          {/* Phase 35  the device opt-in sits directly above the
              per-kind grid, because "which notifications" is a
              meaningless question until "on this phone" is answered.
              Renders nothing when push is off or unsupported. */}
          <div className="mb-4">
            <PushOptIn />
          </div>
          <NotificationPrefsPanel
            initialPrefs={prefs}
            kinds={SEEKER_NOTIFICATION_KINDS}
            emailChannelEnabled={emailChannelEnabled}
            pushChannelEnabled={pushChannelEnabled}
          />
        </section>

        {/* Phase 11.4.3  data-saver toggle. */}
        <section aria-labelledby="data-saver-h" className="md:col-span-2">
          <h2 className="mb-4 border-b-2 border-[color:var(--color-ink)] pb-2 font-display text-xl">
            Data + bandwidth
          </h2>
          <DataSaverPreference initial={account.dataSaverMode} />
        </section>

        {/* Phase 11.4.4  phone + SMS/WhatsApp panel. The panel itself
            renders a dormant "Coming soon" state when both admin flags
            are off, and a verification flow when at least one is on.
            Zero spend before the admin flips a flag. */}
        <section aria-labelledby="phone-h" className="md:col-span-2">
          <h2
            id="phone-h"
            className="mb-4 border-b-2 border-[color:var(--color-ink)] pb-2 font-display text-xl"
          >
            SMS &amp; WhatsApp notifications
          </h2>
          <PhoneChannelPanel
            hasPhone={!!account.phoneE164Enc}
            phoneVerifiedAt={account.phoneVerifiedAt?.toISOString() ?? null}
            smsEnabled={account.smsChannelEnabled}
            whatsappEnabled={account.whatsappChannelEnabled}
            platformSmsEnabled={smsChannelEnabled}
            platformWhatsappEnabled={whatsappChannelEnabled}
          />
        </section>

        <section aria-labelledby="sessions-h" className="md:col-span-2">
          <header className="mb-4 flex items-baseline justify-between border-b-2 border-[color:var(--color-ink)] pb-2">
            <h2 id="sessions-h" className="font-display text-xl">
              {t("sessions")}
            </h2>
            <Button variant="ghost" size="sm" disabled>
              {t("signOutAll")} <span className="ml-2 text-[0.62rem] uppercase tracking-[0.18em]">Soon</span>
            </Button>
          </header>
          <div className="rounded-[var(--radius-md)] border border-dashed border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] p-6">
            <div className="flex items-start gap-3">
              <ShieldCheck
                className="mt-0.5 size-5 shrink-0 text-[color:var(--color-brand)]"
                aria-hidden="true"
              />
              <div>
                <p className="text-sm text-[color:var(--color-ink)]">
                  Your current session is active. Managing sessions across
                  several devices is coming soon.
                </p>
                <p className="mt-2 text-xs text-[color:var(--color-ink-soft)]">
                  In the meantime, you can sign out of this device using the
                  button above, or via the sign-out control in the sidebar.
                </p>
              </div>
            </div>
          </div>
        </section>
      </div>
    </DashboardMasthead>
  );
}
