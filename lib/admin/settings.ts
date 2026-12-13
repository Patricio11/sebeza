/**
 * Phase 7  Platform settings loader (read side).
 *
 * Reads from `platform_settings`. The write Server Action lives at
 * `lib/admin/settings-actions.ts` so this file can stay `"server-only"`
 * and be imported anywhere the ranking SQL / freshness band needs a
 * tunable value.
 *
 * Cache: per-request memoisation via React `cache()`. The DB hit is cheap
 * (a single primary-key lookup) and we don't want to over-engineer
 * invalidation  the admin write Action calls `revalidatePath` for every
 * surface that consumes a setting.
 */

import "server-only";
import { cache } from "react";
import { getDb } from "@/db/client";
import { platformSettings } from "@/db/schema";
import { eq } from "drizzle-orm";

export type SettingKey =
  | "freshness_band_days_fresh"
  | "freshness_band_days_ageing"
  | "ranking_weight_freshness"
  | "ranking_weight_completeness"
  | "ranking_weight_citizen_boost"
  | "feature_flag_2fa_enforced"
  | "feature_flag_email_notifications"
  | "feature_flag_gov_portal"
  // Phase 7.5  k-anonymity floor for the longitudinal outcomes
  // dataset. Cells with fewer than this many distinct profiles
  // are suppressed, with complementary suppression to stop value
  // recovery from row/column totals. Default 10.
  | "outcomes_min_cohort_size"
  // Phase 8  gate the real KYC SaaS adapter. Off by default until
  // partnership + provider are confirmed; until then the mock
  // verifier runs (admin manual approval flow).
  | "feature_flag_kyc_provider"
  // Phase 8  gate the SAQA async worker. Off by default until
  // SAQA NLRD partnership is confirmed; until then admin "Approve"
  // on /admin/verifications flips qualifications directly (Phase 7
  // behaviour).
  | "feature_flag_saqa_worker"
  // Phase 9.7.3  Skills-Shortage Justification Index thresholds.
  // All four are explicit, plain-language knobs (no black-box score):
  //   demand_score          = COUNT(DISTINCT actor_org_id) / 10 in
  //                           the trailing 30-day window
  //   local_supply_ratio    = sa_supply / (demand_score × 10)
  //   foreign_fill_share    = foreign_placements / total_placements
  //   total_placements      = employer_confirmed only
  // Classifier (D1, 2026-05-24):
  //   shortage          if demand >= demand_floor
  //                     AND local_supply_ratio < local_supply_threshold
  //                     AND foreign_fill_share >= foreign_fill_floor
  //                     AND total_placements >= employer_mix_min_placements
  //   supply_available  if demand >= demand_floor
  //                     AND local_supply_ratio >= 1.0
  //   indeterminate     otherwise (shown blank, not guessed)
  | "lmi_demand_floor"
  | "lmi_local_supply_threshold"
  | "lmi_foreign_fill_floor"
  // Reused by 9.7.6 (per-employer governed lookup)  one floor,
  // not two diverging knobs.
  | "employer_mix_min_placements"
  // Phase 9.7.6  per-employer governed lookup gate. Default OFF;
  // ships dormant. Activation pairs with a concrete operational need
  // (purpose-limitation, retention, named operators become concrete
  // at that point). Same dormant-by-default posture as KYC + SAQA.
  | "feature_flag_employer_mix_lookup"
  // Phase 9.16.1  global show/hide for VerificationBadge.
  // Default ON  matches current behaviour, no surprise on deploy.
  // Flipping OFF hides every state (verified / pending / unverified /
  // rejected) across every surface, public + employer + seeker. Useful
  // as a transitional knob while SAQA + KYC verification volume is
  // still thin and the badge would be more noise than signal. Honest
  // either way: the column still exists, the rule still holds
  // we just don't paint anything.
  | "feature_flag_verification_badges_visible"
  // Phase 31 ("Data minimisation", plan drafted as docs/PHASE_9_19_PLAN.md)
  //  gates the ENTIRE ID/passport COLLECTION surface, not just the SaaS
  // verifier (feature_flag_kyc_provider gates that). Default OFF: Sebenza
  // runs on self-reported profiles with zero ID/passport collected  the
  // LinkedIn model with POPIA discipline. Flipping ON is acknowledgement-
  // gated on /admin/verifications (a verification partnership must be
  // confirmed + lawful). IMPORTANT: this flag gates COLLECTION only
  // removal (removeNationalId / revokeMyKyc) always works, because a data
  // subject's right to erase their own ID never switches off.
  | "feature_flag_id_verification_enabled"
  // ──────────────────────────────────────────────────────────────────────
  // Phase 11.4.4  SMS + WhatsApp outbound notification channels.
  // BOTH default OFF; ships dormant. Even when an admin flips one or
  // both ON, the dispatch layer ADDITIONALLY requires (per channel):
  //   (a) the seeker's per-purpose consent
  //   (b) the seeker's per-channel app_user flag
  //   (c) the seeker's phone_verified_at IS NOT NULL
  //   (d) a row in seeker_sms_allowlist for the seeker
  // Multi-gate by design  no external provider is contacted until
  // an admin explicitly approves every single one. Zero spend by
  // default.
  // ──────────────────────────────────────────────────────────────────────
  | "feature_flag_sms_channel_enabled"
  | "feature_flag_whatsapp_channel_enabled"
  // Phase 11.4.4 D6  SAST-hardcoded quiet hours. The dispatch layer
  // refuses to send between these (inclusive start, exclusive end).
  // Hours are integers in [0..23] expressed in UTC+2. Defaults match
  // the plan: 21:00 SAST  07:00 SAST.
  | "feature_flag_sms_quiet_hours_start"
  | "feature_flag_sms_quiet_hours_end"
  // ──────────────────────────────────────────────────────────────────────
  // Phase 13.3  kill-switch above the DB-stored LLM provider config in
  // `llm_providers`. Default OFF; ships dormant. Even when an admin
  // configures + activates a provider, the dispatcher ALSO checks
  // this flag before any outbound call. Same multi-gate posture as
  // SMS / WhatsApp: every single gate must be open before zero spend
  // becomes some spend.
  // ──────────────────────────────────────────────────────────────────────
  | "feature_flag_llm_curriculum_enabled"
  // ──────────────────────────────────────────────────────────────────────
  // Seeker growth suite  three flag-gated seeker features, all default OFF
  // so they ship dark and the admin switches each on when ready:
  //   - skill_journey ("The Climb"): live learning progress + visible rank
  //     payoff + seeker-set proficiency on completion + a growth recap.
  //   - demand_pulse: weekly "your skill is heating up near you" nudge.
  //   - ai_coach: seeker-facing LLM coach (interview practice). ALSO gated
  //     by the LLM dispatcher's provider/budget/s.72 checks  this flag is
  //     just the surface switch.
  // ──────────────────────────────────────────────────────────────────────
  | "feature_flag_seeker_skill_journey"
  | "feature_flag_seeker_demand_pulse"
  | "feature_flag_seeker_ai_coach"
  // Phase 18 ("Living Learning Catalog")  surfaces the seeker path-review
  // feedback loop + the recommend roll-up on learning-path cards. The catalog
  // itself is always DB-backed (18.0); this gates the NEW seeker-facing UI.
  | "feature_flag_living_catalog"
  // Phase 19 ("Custom Skills")  lets seekers add up to 3 self-described skills
  // outside the taxonomy (never searchable until an admin canonicalizes them).
  | "feature_flag_seeker_custom_skills"
  // Phase 20 ("Skill Prerequisites")  compass re-ranking (prereqs bubble above
  // dependents) + "Requires: X" pills + the "Unlocks next" moment on completion.
  | "feature_flag_skill_prereqs"
  // Phase 21 ("Hyper-Local Demand")  city-level demand hotspots on the compass.
  // ALSO gated by top-5-metro + a k-anon floor + the seeker's outcomes_research
  // consent; this flag is just the surface switch.
  | "feature_flag_city_demand"
  // Phase 24 ("Testimonials")  while ON, eligible seekers + employers see the
  // dismissible collection card. Managed from /admin/testimonials (not the
  // settings form) so curation + campaign live on one surface.
  | "testimonial_campaign_active"
  // Phase 34 ("Self Apply")  master switch over the per-vacancy public
  // apply link. While OFF: the employer-side toggle is hidden, every
  // /apply/[token] page renders the calm "not accepting" panel, and the
  // apply actions refuse. Ships dark; the per-vacancy `selfApplyEnabled`
  // toggle is the second gate (both must be open).
  | "feature_flag_vacancy_self_apply"
  // 2026-12-13  shortlist links: an employer or recruiter shares a
  // short list of ACCEPTED candidates on one vacancy with somebody
  // outside Sebenza (the client, a hiring manager). The page shows
  // public profiles only. While OFF the panel is hidden, every
  // /shortlist/<token> page shows the calm "not available" panel and
  // the actions refuse. Ships dark.
  | "feature_flag_shortlist_share"
  // 2026-08  live-selfie verification (docs/SELFIE_VERIFICATION_PLAN.md).
  // Browser-side MediaPipe liveness earns the Verified badge; ships dark.
  | "feature_flag_selfie_verification"
  // 2026-08-19  Work & projects on the seeker profile (ships dark).
  | "feature_flag_seeker_projects"
  // Phase 35  Web Push (VAPID) to a person's own phone. Ships dark.
  // Three gates must ALL be open for a push to leave the building: this
  // flag, an admin-configured + enabled `push` integration row, and the
  // recipient's own per-device browser permission. Flipping this off is
  // a killswitch: it stops sends without touching anybody's
  // subscriptions, so turning it back on does not ask everyone again.
  | "feature_flag_web_push"
  /** 2026-08-26  Career Compass "Learning paths" section (SETA/TVET
   *  cards). Ships dark; admin flips it on /admin/settings. */
  | "feature_flag_learning_paths"
  // 2026-08-28  role blueprints on the Career Compass (docs/ROLE_BLUEPRINTS_PLAN.md).
  | "feature_flag_role_blueprints";

const DEFAULTS: Record<SettingKey, unknown> = {
  freshness_band_days_fresh: 30,
  freshness_band_days_ageing: 90,
  ranking_weight_freshness: 1.0,
  ranking_weight_completeness: 1.0,
  ranking_weight_citizen_boost: 1.08,
  feature_flag_2fa_enforced: false,
  feature_flag_email_notifications: false,
  feature_flag_gov_portal: false,
  outcomes_min_cohort_size: 10,
  feature_flag_kyc_provider: false,
  feature_flag_saqa_worker: false,
  // Phase 9.7.3  see SettingKey doc-comments above.
  lmi_demand_floor: 1.0,
  lmi_local_supply_threshold: 0.5,
  lmi_foreign_fill_floor: 0.5,
  employer_mix_min_placements: 5,
  feature_flag_employer_mix_lookup: false,
  feature_flag_verification_badges_visible: true,
  // Phase 31  ID/passport collection stays dormant until a real
  // verification partnership is confirmed (ack-gated switch).
  feature_flag_id_verification_enabled: false,
  // Phase 11.4.4  all four default to OFF / SAST 2107. Dormant ship.
  feature_flag_sms_channel_enabled: false,
  feature_flag_whatsapp_channel_enabled: false,
  feature_flag_sms_quiet_hours_start: 21,
  feature_flag_sms_quiet_hours_end: 7,
  // Phase 13.3  LLM kill-switch. Default OFF; admin must explicitly
  // flip ON after configuring + testing a provider on /admin/llm.
  feature_flag_llm_curriculum_enabled: false,
  // Seeker growth suite  ship dark, admin switches each on.
  feature_flag_seeker_skill_journey: false,
  feature_flag_seeker_demand_pulse: false,
  feature_flag_seeker_ai_coach: false,
  feature_flag_living_catalog: false,
  feature_flag_seeker_custom_skills: false,
  feature_flag_skill_prereqs: false,
  feature_flag_city_demand: false,
  testimonial_campaign_active: false,
  // Phase 34  Self Apply ships dark.
  feature_flag_vacancy_self_apply: false,
  feature_flag_shortlist_share: false,
  feature_flag_selfie_verification: false,
  feature_flag_seeker_projects: false,
  feature_flag_web_push: false,
  feature_flag_learning_paths: false,
  feature_flag_role_blueprints: false,
};

/**
 * Read a single setting. Returns the JSONB value as-is; the caller
 * narrows the type. Falls back to the bundled default if the row is
 * missing  so a brand-new DB without seeds still boots.
 */
export const getSetting = cache(
  async <T = unknown>(key: SettingKey): Promise<T> => {
    const db = getDb();
    const rows = await db
      .select({ value: platformSettings.value })
      .from(platformSettings)
      .where(eq(platformSettings.key, key))
      .limit(1);
    if (rows.length === 0 || rows[0]?.value === undefined) {
      return DEFAULTS[key] as T;
    }
    return rows[0].value as T;
  },
);

/**
 * Read every known setting in one go. Used by `/admin/settings` to
 * render the editor. Falls back to defaults per key.
 */
export async function getAllSettings(): Promise<Record<SettingKey, unknown>> {
  const db = getDb();
  const rows = await db
    .select({ key: platformSettings.key, value: platformSettings.value })
    .from(platformSettings);
  const map: Record<string, unknown> = { ...DEFAULTS };
  for (const r of rows) map[r.key] = r.value;
  return map as Record<SettingKey, unknown>;
}

export { DEFAULTS as SETTING_DEFAULTS };
