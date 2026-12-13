/**
 * Phase 7 (Task 7.6)  Notification kinds catalog.
 *
 * Single source of truth for: the in-app default, the email default
 * (currently always off; Phase 8 wires Resend and flips these),
 * the audience tag, and the human-readable label for the preferences
 * panel.
 *
 * Adding a new kind:
 *   1. Add an entry here.
 *   2. Add the `createNotification({ kind: '…' })` call where the
 *      action runs.
 *   3. If it's a new audit-log shape too, extend `AuditKind` in
 *      `lib/audit/index.ts`.
 *
 * NEVER reference a kind in code without an entry here  the type
 * checker enforces this via `NotificationKind`.
 */

export type NotificationAudience =
  | "seeker"          // affected seeker only
  | "self"            // the signed-in user, role-agnostic (suspend/restore)
  | "org_members"     // every member of the org
  | "all_admins";     // every admin (broadcast)

export interface NotificationKindMeta {
  /** Default for `notification_prefs[kind].inApp` when unset. */
  defaultInApp: boolean;
  /** Default for `notification_prefs[kind].email` when unset. */
  defaultEmail: boolean;
  /**
   * Phase 35  default for `notification_prefs[kind].push` when unset.
   *
   * Optional, and omitted means OFF. A push interrupts someone's day on
   * a device they carry, so the default is silence and the exceptions
   * are listed explicitly in `PUSH_DEFAULT_ON` below. Users can still
   * switch push on for any kind from the preferences panel.
   */
  defaultPush?: boolean;
  /** Who receives this kind. */
  audience: NotificationAudience;
  /** Label on the preferences panel. */
  label: string;
  /** Short description on the preferences panel. */
  description: string;
  /**
   * Dedupe window in seconds. If the same `(userId, kind)` (and
   * dedupeKey, when set) has fired inside this window, we silently
   * collapse the duplicate. `0` = no dedupe (every event is its own
   * notification  placements, suspensions etc).
   */
  dedupeWindowSeconds: number;
}

export const NOTIFICATION_CATALOG = {
  "profile.viewed": {
    defaultInApp: false, // noisy when an employer refreshes
    defaultEmail: false,
    audience: "seeker",
    label: "An employer viewed your profile",
    description:
      "Quietly de-duplicated per organisation per day. Off by default to keep your bell calm.",
    dedupeWindowSeconds: 24 * 60 * 60,
  },
  // 2026-08-26  the one gentle profile nudge: 24h after signup, only
  // when the profile is under half complete, once ever. Email on
  // because the person may not be back yet; push OFF (a nudge is not
  // a clock).
  "profile.completeness.nudge": {
    defaultInApp: true,
    defaultEmail: true,
    audience: "seeker",
    label: "Finish-your-profile reminder",
    description:
      "A reminder the day after you join if your profile is under half complete, with exactly what is missing.",
    dedupeWindowSeconds: 0,
  },
  // 2026-12-09  the ONE follow-up, for a profile still missing what an
  // employer reads first. Sent by the daily job or as a town update when
  // employers in that town are being introduced to Sebenza. Once ever
  // (profiles.profile_followup_sent_at). Push OFF: not a clock.
  "profile.completeness.followup": {
    defaultInApp: true,
    defaultEmail: true,
    audience: "seeker",
    label: "Profile follow-up",
    description:
      "One follow-up if your profile is still missing a photo, a summary or skills, or when employers in your town are being invited. Sent once, never repeated.",
    dedupeWindowSeconds: 0,
  },
  "contact.revealed": {
    defaultInApp: true,
    defaultEmail: false,
    audience: "seeker",
    label: "An employer revealed your contact",
    description:
      "POPIA: every reveal is audit-logged. You see it here too so trust runs both ways.",
    dedupeWindowSeconds: 0,
  },
  "document.downloaded": {
    defaultInApp: true,
    defaultEmail: false,
    audience: "seeker",
    label: "An employer downloaded one of your documents",
    description: "Triggered when a verified employer downloads a qualification.",
    dedupeWindowSeconds: 0,
  },
  "placement.confirmed": {
    defaultInApp: true,
    defaultEmail: false,
    audience: "seeker",
    label: "A placement was confirmed for you",
    description:
      "The employer logged the hire through Sebenza, this counts toward the national placement total.",
    dedupeWindowSeconds: 0,
  },
  "qualification.verified": {
    defaultInApp: true,
    defaultEmail: false,
    audience: "seeker",
    label: "A qualification was verified",
    description: "Admins reviewed your evidence and confirmed it.",
    dedupeWindowSeconds: 0,
  },
  // Phase 17 ("Demand Pulse", flag-gated)  weekly nudge when employer demand
  // for one of the seeker's skills / profession spikes in their province. Reads
  // the same employer-search signal the Career Compass uses. In-app default ON,
  // email default OFF (low intrusion); 6-day dedupe so a cron restart is safe.
  "demand.pulse": {
    defaultInApp: true,
    defaultEmail: false,
    audience: "seeker",
    label: "A skill of yours is heating up",
    description:
      "A gentle weekly heads-up when employers are searching more for one of your skills (or your profession) in your province, read straight off the live demand signal. In the bell by default; turn on email if you'd like it pushed.",
    dedupeWindowSeconds: 6 * 24 * 60 * 60,
  },
  // Phase 18.2 ("Living Learning Catalog")  weekly heartbeat to admins when
  // learning paths haven't been re-verified in 90+ days, so the catalog can't
  // silently rot. In-app on, email off; 6-day dedupe (cron-restart safe).
  "admin.learning_path.stale": {
    defaultInApp: true,
    defaultEmail: false,
    audience: "all_admins",
    label: "Learning paths need re-verification",
    description:
      "A weekly heads-up when one or more learning paths haven't been re-verified in over 90 days. Open /admin/learning-paths to review and re-verify them.",
    dedupeWindowSeconds: 6 * 24 * 60 * 60,
  },
  "qualification.rejected": {
    defaultInApp: true,
    defaultEmail: false,
    audience: "seeker",
    label: "A qualification was rejected",
    description: "Includes the admin's reason so you can fix it and re-submit.",
    dedupeWindowSeconds: 0,
  },
  "account.suspended": {
    defaultInApp: true,
    defaultEmail: false,
    audience: "self",
    label: "Your account was suspended",
    description: "You'll see the reason on your dashboard the next time you sign in.",
    dedupeWindowSeconds: 0,
  },
  "account.restored": {
    defaultInApp: true,
    defaultEmail: false,
    audience: "self",
    label: "Your account was restored",
    description: "Access is back.",
    dedupeWindowSeconds: 0,
  },
  "org.verified": {
    defaultInApp: true,
    defaultEmail: false,
    audience: "org_members",
    label: "Your organisation was verified",
    description: "Employer search is now unlocked for every member.",
    dedupeWindowSeconds: 0,
  },
  "org.rejected": {
    defaultInApp: true,
    defaultEmail: false,
    audience: "org_members",
    label: "Your organisation submission was rejected",
    description: "Includes the admin's reason so you can re-submit.",
    dedupeWindowSeconds: 0,
  },
  "moderation.reported": {
    defaultInApp: true,
    defaultEmail: false,
    audience: "all_admins",
    label: "A profile was reported",
    description: "Lands in /admin/moderation for triage.",
    dedupeWindowSeconds: 0,
  },
  "verification.queued": {
    defaultInApp: false, // high-volume; admins use the queue page
    defaultEmail: false,
    audience: "all_admins",
    label: "Something is awaiting verification",
    description: "Off by default. The queue page is the canonical surface.",
    dedupeWindowSeconds: 10 * 60,
  },
  "status.stale.warning": {
    defaultInApp: true,
    defaultEmail: false,
    audience: "seeker",
    label: "Employment status nudges",
    description:
      "A nudge when your employment status hasn't been confirmed for a while, so employers see something current.",
    dedupeWindowSeconds: 7 * 24 * 60 * 60,
  },
  "saved_search.new_matches": {
    defaultInApp: true,
    defaultEmail: false,
    audience: "org_members",
    label: "New matches on a saved search",
    description: "Rolled up once a day, so a busy day doesn't flood you.",
    dedupeWindowSeconds: 24 * 60 * 60,
  },
  // ──────────────────────────────────────────────────────────────────────
  // Phase 9.8.4 + 9.8.5  vacancy invitations + responses.
  // Email defaults ON: these are transactional lifecycle events (a
  // specific action affecting a specific person) and read identically
  // to a verification email in intent. Recipients can still opt out
  // per kind in /dashboard/notifications/preferences. Sending is
  // additionally gated by the platform-wide
  // `feature_flag_email_notifications` killswitch.
  // ──────────────────────────────────────────────────────────────────────
  "vacancy.invite": {
    defaultInApp: true,
    defaultEmail: true,
    audience: "seeker",
    label: "A verified employer flagged you for a specific role",
    description:
      "Sent when an employer invites you to a vacancy they're trying to fill. You can accept, decline, or decline with a reason. Declining is free, it never affects your visibility in search.",
    dedupeWindowSeconds: 0, // every distinct invite is its own notification
  },
  // The counter-offer. The employer answered a decline with ONE
  // improved offer; this tells the seeker. Push is on by default: it
  // is the highest-signal actionable event a seeker receives after the
  // invitation itself, and the role can fill or close at any moment,
  // which is as real a clock as an expiry date.
  // Interview scheduling (docs/INTERVIEWS_PLAN.md). Both seeker kinds
  // are time-critical by nature: an interview IS a clock. Push on.
  "interview.scheduled": {
    defaultInApp: true,
    defaultEmail: true,
    audience: "seeker",
    label: "An interview was scheduled with you",
    description:
      "The date, time, place and instructions, with one-tap add-to-calendar. You can confirm, or say you can't make it.",
    dedupeWindowSeconds: 0,
  },
  "interview.cancelled": {
    defaultInApp: true,
    defaultEmail: true,
    audience: "seeker",
    label: "An interview was cancelled",
    description:
      "Sent immediately when an employer cancels a scheduled interview, so you never travel for a meeting that is off.",
    dedupeWindowSeconds: 0,
  },
  // The 3-day reminder, both sides. A calendar helps only people who
  // use calendars; the reminder is the platform doing the remembering.
  "interview.reminder": {
    defaultInApp: true,
    defaultEmail: true,
    audience: "seeker",
    label: "Interview reminder",
    description:
      "A reminder three days before a scheduled interview, with the full details again.",
    dedupeWindowSeconds: 0,
  },
  "interview.reminder.employer": {
    defaultInApp: true,
    defaultEmail: true,
    audience: "org_members",
    label: "Interview reminder",
    description:
      "A reminder three days before an interview your organisation scheduled.",
    dedupeWindowSeconds: 0,
  },
  "interview.response": {
    defaultInApp: true,
    defaultEmail: true,
    audience: "org_members",
    label: "A candidate responded to an interview",
    description:
      "Fires when an invited candidate confirms the interview or says they can't make it.",
    dedupeWindowSeconds: 0,
  },
  // 2026-12-13  shortlist links. The seeker is told every time their
  // profile is put on a list for somebody outside Sebenza: that notice
  // is the transparency half of the feature, so it defaults ON.
  // Named "share", not "shortlist", on purpose: DPIA R3 keeps an
  // employer's INTERNAL shortlisting silent (catalog.test.ts pins that
  // no kind mentions it). This is a different act, a disclosure to
  // somebody outside Sebenza, and that one the person must hear about.
  "vacancy.share.sent": {
    defaultInApp: true,
    defaultEmail: true,
    audience: "seeker",
    label: "An employer shared your profile with their hiring contact",
    description:
      "Sent when an employer or recruiter puts you on a shortlist link for a role you accepted. The person who opens it sees your public profile only, never your contact details.",
    dedupeWindowSeconds: 0,
  },
  "vacancy.share.response": {
    defaultInApp: true,
    defaultEmail: false,
    audience: "org_members",
    label: "Someone answered on a shortlist link",
    description:
      "Fires when the person you sent a shortlist link to marks a candidate as interested or not now.",
    dedupeWindowSeconds: 0,
  },
  "vacancy.offer": {
    defaultInApp: true,
    defaultEmail: true,
    audience: "seeker",
    label: "An employer came back with an offer",
    description:
      "After you decline an invitation, the employer may answer once with an improved offer. Accepting is up to you, and declining again is final: they cannot offer twice.",
    dedupeWindowSeconds: 0,
  },
  "vacancy.invite.expired": {
    defaultInApp: true,
    defaultEmail: true,
    audience: "seeker",
    label: "A vacancy invite expired without a response",
    description:
      "Polite reminder when an invitation's response window passed. The role may have been filled in the meantime, no action required.",
    dedupeWindowSeconds: 0,
  },
  // G11  the only aggregate signal an employer gets. Everything else
  // in this catalogue is per-seeker and per-event, so a recruiter whose
  // vacancy is quietly failing finds out by noticing.
  //
  // The bar for firing is deliberately high: the vacancy is open, it
  // declared how many people it needs, it is still short, and there is
  // nobody left to hear from. That last clause is what stops this being
  // a nag. If even one invitation is pending, the recruiter is waiting
  // on someone, not stuck, and we say nothing.
  "vacancy.pipeline.stalled": {
    defaultInApp: true,
    defaultEmail: true,
    audience: "org_members",
    label: "A vacancy is short and nobody is left to respond",
    description:
      "Fires when an open vacancy still needs people, every invitation has been answered, expired or withdrawn, and there is nobody pending. Once a week per vacancy at most.",
    dedupeWindowSeconds: 7 * 24 * 60 * 60,
  },
  "vacancy.invite.unanswered": {
    defaultInApp: true,
    defaultEmail: true,
    audience: "org_members",
    label: "An invited seeker didn't respond in time",
    description:
      "Fires nightly when a vacancy invitation passes its expiry window without an accept or decline. Helps you keep your pipeline honest.",
    dedupeWindowSeconds: 0,
  },
  // Phase 9.19 D8  optional 7-days-after-invite gentle reminder.
  // Off by default per vacancy (vacancies.follow_up_nudges_enabled);
  // capped at one nudge per invite ever via the cron's dedupeKey
  // (invitationId). Re-nudging is harassment.
  "vacancy.invite.followup": {
    defaultInApp: true,
    defaultEmail: true,
    audience: "seeker",
    label: "Gentle reminder about a pending invitation",
    description:
      "A single follow-up fires one week after an invitation if you haven't responded yet. Capped at one per invite ever, the employer chose to enable nudges on this vacancy. You can still accept, decline, or decline with a reason.",
    dedupeWindowSeconds: 0,
  },
  // Phase 9.20 D2  the lifecycle check-in-due cron. Fires when a
  // placement's 3/6/12-month-then-annual milestone passes without a
  // confirmation. Cap: one notification per (placement × milestone)
  // via NOT EXISTS on the notifications table. Default email OFF;
  // this is a periodic prompt, not a transactional event, and we
  // don't want to push it to email until the cadence has been
  // observed in practice.
  "placement.status.check_due": {
    defaultInApp: true,
    defaultEmail: false,
    audience: "org_members",
    label: "An employee's status check is due",
    description:
      "Fires nightly when a placement passes one of its check-in milestones (3 / 6 / 12 months, then annual) without an Owner / Recruiter confirming the person is still in the role. One question, one tap, keeps the platform's retention figure honest.",
    dedupeWindowSeconds: 0,
  },
  // Phase 9.23  employment-verification outcome. Fires once when a
  // verification request transitions to verified / declined /
  // disputed / expired / superseded. Body is binary-outcome only
  // (D9: no retaliation surface  the seeker never sees the
  // contact's actual choice text). Default email ON because this is
  // a transactional state change the seeker requested.
  "employment.verification.outcome": {
    defaultInApp: true,
    defaultEmail: true,
    audience: "seeker",
    label: "Employment-verification outcome",
    description:
      "Fires when the contact you nominated responds to your employment-verification request, or when the 14-day window closes without a response. Binary outcome only, the contact's actual response stays in their conversation with the platform, never surfaces to you beyond verified vs not.",
    dedupeWindowSeconds: 0,
  },
  "vacancy.response": {
    defaultInApp: true,
    defaultEmail: true,
    audience: "org_members",
    label: "A seeker responded to a vacancy invitation",
    description:
      "Fires when an invited seeker accepts, accepts with notice, or declines. The decline-reason, if one was given, is included so you can read the market signal.",
    dedupeWindowSeconds: 0,
  },
  "vacancy.reconsider": {
    defaultInApp: true,
    defaultEmail: true,
    audience: "org_members",
    label: "A seeker who previously declined wants to reconsider",
    description:
      "The change-of-mind path: a declined seeker tapped \"Express interest again.\" Human workflow, not a dead end, re-open the conversation if the role is still open.",
    dedupeWindowSeconds: 0,
  },
  // Suggestion approval loop (docs/SUGGESTION_APPROVAL_LOOP_PLAN.md):
  // fires to the SUBMITTER when an admin promotes or merges their
  // "Other" taxonomy suggestion (skill / profession / organisation /
  // institution) or canonicalizes their custom skill. The body says
  // exactly what happened - including, for seekers, that the approved
  // skill now sits on their profile. Contribution deserves closure;
  // rejection stays deliberately quiet.
  "taxonomy.suggestion.approved": {
    defaultInApp: true,
    defaultEmail: false,
    audience: "self",
    label: "A suggestion you made was approved",
    description:
      "Fires when something you added as “not listed” (a skill, profession, employer, or institution) is approved into the official register. If it was a skill you suggested for your own profile, it is added there automatically.",
    dedupeWindowSeconds: 0,
  },
  // Phase 34  Self Apply. Fires per application (no dedupe: each
  // applicant is their own event, like placements). Default ON both
  // channels  an employer who switched the public link ON is asking
  // for applicants; email still rides the platform-wide killswitch.
  "vacancy.self_apply": {
    defaultInApp: true,
    defaultEmail: true,
    audience: "org_members",
    label: "Someone applied via your public vacancy link",
    description:
      "Fires when a seeker applies through a vacancy's public Self Apply link. They arrive in the vacancy pipeline as an accepted candidate with a \"Self-applied\" chip. Review and shortlist them exactly like invited seekers.",
    dedupeWindowSeconds: 0,
  },
  // ──────────────────────────────────────────────────────────────────────
  // Phase 9.10  employer KYC / org-vetting lifecycle. Transactional
  // events; default ON like the vacancy + verification kinds.
  // Recipients can opt out per kind in /employer/notifications/
  // preferences. Sending is still gated by the platform-wide
  // `feature_flag_email_notifications` killswitch.
  // ──────────────────────────────────────────────────────────────────────
  "org.documents.submitted": {
    defaultInApp: true,
    defaultEmail: true,
    audience: "org_members",
    label: "We received your verification application",
    description:
      "Confirmation that your onboarding documents were submitted. Our team typically reviews within one business day.",
    dedupeWindowSeconds: 0,
  },
  "org.review.changes": {
    defaultInApp: true,
    defaultEmail: true,
    audience: "org_members",
    label: "Our team asked you to revise your application",
    description:
      "An admin requested specific changes to your onboarding submission. Your application form is open again with the admin's note pinned at the top, edit and resubmit.",
    dedupeWindowSeconds: 0,
  },
  // ──────────────────────────────────────────────────────────────────────
  // Phase 9.11  vacancy-outcome loop. Honest closure for accepted
  // invitees who weren't selected when the vacancy got filled. Body
  // composes vacancy requirements vs. the recipient's profile (NEVER
  // the hired person's data, per D4) and links to Career Compass for
  // any missing skills.
  // ──────────────────────────────────────────────────────────────────────
  // G13  closure WITHOUT a recorded hire. The 9.11 fan-out only fires
  // when an employer logs who they hired, so anyone who took "Skip, log
  // later" or simply closed the vacancy left their accepted candidates
  // holding a live invitation forever. This is the honest version of
  // that ending: the role is over, and we say plainly that we do not
  // know who got it, because we do not.
  "vacancy.outcome.closed": {
    defaultInApp: true,
    defaultEmail: true,
    audience: "seeker",
    label: "A vacancy you accepted was closed",
    description:
      "Sent when a role you accepted stops being open without a hire being recorded on Sebenza. It may have been filled elsewhere, or paused. Your profile, your status and your visibility in search are untouched.",
    dedupeWindowSeconds: 0,
  },
  "vacancy.outcome.other-hired": {
    defaultInApp: true,
    defaultEmail: true,
    audience: "seeker",
    label: "A vacancy you accepted was filled with someone else",
    description:
      "Honest closure when an employer hires someone else from a vacancy you accepted. Includes a comparison to the role's requirements (not the hired person's profile) and a Career Compass path for any skills the role wanted that your profile didn't show.",
    dedupeWindowSeconds: 0,
  },
  // ──────────────────────────────────────────────────────────────────────
  // Phase 9.12  the learning loop. Two kinds with deliberately
  // asymmetric defaults:
  //  - `learning.completed` is positive payoff (a skill landed on the
  //    profile + rank shifted). Email default ON, exempt from the D5
  //    cross-kind cap  celebration is never throttled.
  //  - `learning.nudge` is a gentle "still working on it?" check on
  //    stalled items. In-app default ON, email default OFF (lower
  //    intrusion)  AND subject to the D5 cross-kind weekly cap
  //    (combined with `vacancy.outcome.other-hired`) enforced
  //    cron-side in 9.12.6 to avoid demoralizing recipients.
  // ──────────────────────────────────────────────────────────────────────
  "learning.completed": {
    defaultInApp: true,
    defaultEmail: true,
    audience: "seeker",
    label: "You completed a learning item",
    description:
      "Celebrates honestly when you mark a learning item complete, the skill lands on your profile as self-attested (via learning) and your projected rank in your local pool shifts. Email channel default-on; opt out per kind if you'd rather only see it in the bell.",
    dedupeWindowSeconds: 0,
  },
  "learning.nudge": {
    defaultInApp: true,
    defaultEmail: false,
    audience: "seeker",
    label: "A learning item has gone quiet",
    description:
      "Gentle once-only check-in when a learning item sits without progress for a while. Conservative by design: in-app only by default, frequency-capped across the week alongside other lifecycle nudges so we never stack two demoralising pings.",
    dedupeWindowSeconds: 0,
  },
  // ──────────────────────────────────────────────────────────────────────
  // Phase 9.15  taxonomy suggestion queue. Admins are notified when a
  // user picks "Other" + enters a free-text profession or institution
  // value. Dedupe per (kind, lower(customText))  24h window keeps the
  // bell calm when the same text gets re-submitted across many users.
  // Admin queue page at /admin/taxonomy/suggestions is the canonical
  // surface; email channel stays off to avoid noise.
  // ──────────────────────────────────────────────────────────────────────
  "taxonomy.suggestion.received": {
    defaultInApp: true,
    defaultEmail: false,
    audience: "all_admins",
    label: "A new taxonomy suggestion landed",
    description:
      "A user picked \"Other\" and entered a free-text profession or institution that isn't in the canonical list. Review on /admin/taxonomy/suggestions, promote it, merge it into an existing entry (fixes misspellings), or reject it. Rejection never erases the user's data.",
    dedupeWindowSeconds: 24 * 60 * 60,
  },
  // Phase 9.16  admin-mediated seeker ID verification. Mirrors the
  // qualification.verified / .rejected pair: the document the seeker
  // uploaded has been reviewed by an admin, with an outcome they need
  // to know about. Email defaults stay off (Phase 8 will flip once
  // Resend is wired); in-app on because the seeker is blocked from
  // some surfaces until KYC is settled.
  "kyc.approved": {
    defaultInApp: true,
    defaultEmail: false,
    audience: "seeker",
    label: "Your identity document was approved",
    description: "Admins reviewed your ID and confirmed it. You're KYC-verified.",
    dedupeWindowSeconds: 0,
  },
  "kyc.rejected": {
    defaultInApp: true,
    defaultEmail: false,
    audience: "seeker",
    label: "Your identity document was rejected",
    description: "Includes the admin's reason so you can re-upload a clearer copy.",
    dedupeWindowSeconds: 0,
  },
  // Phase 9.17  fires to every member of the inviting org when a
  // seeker completes sign-up via the invitation link. Same broadcast
  // pattern as Phase 9.10's org.documents.submitted: any seat on the
  // org sees the outcome. In-app default-on so the inviter actually
  // notices; email default-off (Phase 8 flag still gates the channel
  // for all email kinds).
  "org.seeker_invite.accepted": {
    defaultInApp: true,
    defaultEmail: false,
    audience: "org_members",
    label: "An invited seeker joined Sebenza",
    description:
      "Someone you invited completed sign-up. Open the Invites tab to see who.",
    dedupeWindowSeconds: 0,
  },
  // Phase 9.17  fires to every admin when a recipient hits the
  // report-this-invite path. High-urgency  no dedupe so repeated
  // reports stay visible. In-app default-on, email default-off.
  "org.seeker_invite.reported": {
    defaultInApp: true,
    defaultEmail: false,
    audience: "all_admins",
    label: "Seeker invitation reported",
    description:
      "An invitation recipient flagged an invite as abusive. Open the admin verifications page to review the inviting org.",
    dedupeWindowSeconds: 0,
  },
  // ──────────────────────────────────────────────────────────────────────
  // Phase 11.1.1  weekly seeker digest. Email-first by design (the
  // whole point is to reach seekers who haven't opened the app this
  // week)  in-app default OFF so the bell isn't doubled-up with the
  // very same numbers the dashboard already shows. The Monday cron
  // composes it from the activity feed + rank + freshness queries
  // we already run; no new data category. Per the platform-wide
  // killswitch, email still won't dispatch unless
  // `feature_flag_email_notifications` is on.
  // ──────────────────────────────────────────────────────────────────────
  "seeker.weekly_digest": {
    defaultInApp: false,
    defaultEmail: true,
    audience: "seeker",
    label: "Weekly recap email",
    description:
      "Every Monday morning: a short email with the activity, rank, and freshness changes from the past 7 days. Off-channel reach for the weeks you don't open the app. You can opt out anytime, the email itself carries the preferences link.",
    dedupeWindowSeconds: 6 * 24 * 60 * 60,
  },
  // Phase 11.2.2  cost-driven swap to a free alternative. Quiet
  // confirmation that the platform heard the cost signal and pointed
  // somewhere actionable. In-app default ON; email default OFF (the
  // seeker is mid-flow on the dashboard, the bell is enough). No
  // dedupe  each swap is a deliberate action.
  "learning.swapped_to_free": {
    defaultInApp: true,
    defaultEmail: false,
    audience: "seeker",
    label: "Switched to a free learning alternative",
    description:
      "Fires when you abandoned a paid path for cost or access reasons and accepted the free alternative on the spot. The original abandonment is preserved as honest signal for SA-policy analytics; this celebrates the swap.",
    dedupeWindowSeconds: 0,
  },
  // Phase 11.3.1  pause-searchability confirmation. Quiet
  // acknowledgement that the seeker just stepped out of the recruiter
  // funnel for a defined window  the artefact lives in /dashboard/
  // privacy; the bell row is the receipt.
  "consent.searchability.paused": {
    defaultInApp: true,
    defaultEmail: false,
    audience: "seeker",
    label: "Searchability paused",
    description:
      "Confirmation that you paused appearing in employer search for a defined window. Your record stays intact, existing relationships hold, and you are put back automatically on the date you chose.",
    dedupeWindowSeconds: 0,
  },
  // Phase 11.4.2  warm-intent capture. Fires when a followed
  // employer opens a vacancy matching the seeker's profession +
  // province. In-app by default; email off (the seeker chose to
  // follow  the bell is the right surface, not the inbox). Day-long
  // dedupe across the same (user × org) to absorb employer-burst
  // publishing (multiple vacancies in a row).
  "employer.opened_vacancy.in_your_pool": {
    defaultInApp: true,
    defaultEmail: false,
    audience: "seeker",
    label: "A followed employer opened a role in your pool",
    description:
      "Fires when an employer you've followed publishes a new vacancy in your profession + province. Day-long dedupe so a burst of postings doesn't flood the bell.",
    dedupeWindowSeconds: 24 * 60 * 60,
  },
} as const satisfies Record<string, NotificationKindMeta>;

export type NotificationKind = keyof typeof NOTIFICATION_CATALOG;

/**
 * Phase 35  the only kinds that push by default.
 *
 * The test for membership is narrow: would a person want their phone to
 * buzz for this, at the moment it happens, because there is something
 * they can do about it and a clock running? An invitation passes (it
 * expires). Closure and receipts do not, however welcome they are, so
 * they stay opt-in.
 *
 * Note what is deliberately NOT here: `vacancy.invite.expired`. It is
 * written by a 03:45 cron, it is bad news, and there is nothing left to
 * do about it. Waking someone at four in the morning to tell them they
 * missed something is not a notification, it is a poke in the ribs.
 */
export const PUSH_DEFAULT_ON = new Set<string>([
  "vacancy.invite",
  "vacancy.invite.followup",
  "vacancy.offer",
  "interview.scheduled",
  "interview.cancelled",
  // The reminder exists to interrupt: that is its whole job.
  "interview.reminder",
]);

export interface NotificationPref {
  inApp: boolean;
  email: boolean;
  /** Phase 35  web push to the user's opted-in devices. */
  push: boolean;
}
export type NotificationPrefMap = Partial<Record<NotificationKind, NotificationPref>>;

export function defaultPrefFor(kind: NotificationKind): NotificationPref {
  const meta = NOTIFICATION_CATALOG[kind] as NotificationKindMeta;
  return {
    inApp: meta.defaultInApp,
    email: meta.defaultEmail,
    push: meta.defaultPush ?? PUSH_DEFAULT_ON.has(kind),
  };
}

/**
 * Returns the effective preference (merged with catalog defaults).
 * Used both at write time (to silently skip when `inApp: false`) and
 * on the preferences UI to populate toggle states.
 */
export function effectivePref(
  prefs: NotificationPrefMap | null | undefined,
  kind: NotificationKind,
): NotificationPref {
  const stored = prefs?.[kind];
  const dflt = defaultPrefFor(kind);
  return {
    inApp: stored?.inApp ?? dflt.inApp,
    email: stored?.email ?? dflt.email,
    push: stored?.push ?? dflt.push,
  };
}
