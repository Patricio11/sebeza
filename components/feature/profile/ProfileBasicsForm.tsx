"use client";

/**
 * Client island that wraps the profile-editor sections (identity / location /
 * professional / bio). Submits to `updateProfileBasics`. Skills, national ID,
 * and academic record have their own islands so saves can be partial.
 */

import { useEffect, useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import {
  isStaleServerActionError,
  reloadOnceForNewVersion,
} from "@/lib/client/stale-deploy";
import {
  TextField,
  TextareaField,
  SelectField,
} from "@/components/ui/FormField";
import { Checkbox } from "@/components/ui/Checkbox";
import { ComboboxField } from "@/components/ui/ComboboxField";
import { MultiSelectComboboxField } from "@/components/ui/MultiSelectComboboxField";
import { submitTaxonomySuggestion } from "@/lib/taxonomy/suggestions";
import { ProfileCompleteness } from "@/components/ui/ProfileCompleteness";
import { updateProfileBasics } from "@/lib/profile/actions";
import { citySlugFor, provinceSlugFor } from "@/lib/geo/canonical";
import { PROVINCES } from "@/lib/mock/taxonomy";
import { COUNTRIES, flagEmoji } from "@/lib/taxonomy/countries";
import type { Seniority } from "@/lib/mock/types";
import { useSessionDraft } from "@/lib/hooks/useSessionDraft";

interface InitialValues {
  displayName: string;
  profession: string;
  /**
   * Phase 13.10  additional profession lanes (cap 3). LABELS, not
   * slugs  matches the storage convention of the primary `profession`
   * field. Empty array on legacy rows; the editor opens to "no
   * secondaries" by default.
   */
  secondaryProfessions: string[];
  seniority: Seniority | null;
  city: string;
  province: string;
  /** Stored display label (e.g. "Zimbabwe"); used to preselect the
   *  country picker for non-citizens. NULL for citizens / legacy rows. */
  nationality: string | null;
  isCitizen: boolean;
  bio: string;
  completeness: number;
  /** Phase 9.9  total years of professional experience. NULL = "rather
   *  not say." UI accepts blank or 0..60. */
  yearsExperience: number | null;
}

/** Phase 13.10 D2  cap on secondary professions. Set in one place so
 *  the form, action validation, and tests stay in lockstep. */
const SECONDARY_PROFESSIONS_MAX = 3;

interface Props {
  initial: InitialValues;
  /** Slug list for the profession select (full set in Phase 7 admin). */
  professions: { slug: string; label: string; aliases?: string[] }[];
  /** Where the SectionHeading lives  left intact so the existing eyebrow numbering is unaffected. */
  identityHeading: React.ReactNode;
  locationHeading: React.ReactNode;
  professionalHeading: React.ReactNode;
  /** Localized field labels passed in by the server component. */
  labels: {
    displayName: string;
    displayNameHelp: string;
    province: string;
    city: string;
    willingToRelocate: string;
    profession: string;
    seniority: string;
    bio: string;
    bioHelp: string;
    saveButton: string;
    completenessLive: string;
    nationality: string;
  };
}

export function ProfileBasicsForm({
  initial,
  professions,
  identityHeading,
  locationHeading,
  professionalHeading,
  labels,
}: Props) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);
  const tStatus = useTranslations("seekerDash.skillsGroups");
  const router = useRouter();
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">(
    "idle",
  );
  const [savedAt, setSavedAt] = useState<string | null>(null);

  const [displayName, setDisplayName] = useState(initial.displayName);
  const [profession, setProfession] = useState(initial.profession);
  // Phase 13.10  cap at SECONDARY_PROFESSIONS_MAX in onChange; the
  // server action also caps independently (D2 invariant).
  const [secondaryProfessions, setSecondaryProfessions] = useState<string[]>(
    initial.secondaryProfessions ?? [],
  );
  // Feedback for a suggested (non-canonical) profession: it goes to the
  // admin queue rather than onto the profile, because the save action
  // structurally refuses non-canonical labels.
  const [professionSuggestion, setProfessionSuggestion] = useState<
    string | null
  >(null);
  const [seniority, setSeniority] = useState<Seniority | null>(
    initial.seniority,
  );
  // The DB holds LABELS ("Western Cape"); the pickers work in slugs.
  // Map on load so the current value is selected instead of blank; the
  // server maps back to labels on save (docs/GEO_LABEL_CANONICAL_PLAN.md).
  const [province, setProvince] = useState(
    provinceSlugFor(initial.province) ?? initial.province,
  );
  const [city, setCity] = useState(
    citySlugFor(initial.city, initial.province) ?? initial.city,
  );
  // Phase 31 final shape (operator, 2026-07-21)  ONE nationality picker
  // for everyone; no "are you a citizen?" control (the two-class flag is
  // derived server-side from the picked country). Free text stays retired
  //  labels always derive from the ISO code.
  const [nationalityCode, setNationalityCode] = useState<string>(() => {
    // Stored label → code. Legacy labels that don't match the catalogue
    // (old free-text demonyms) fall back via the stored citizen flag so
    // the picker starts on a sensible value.
    const matched = COUNTRIES.find(
      (c) => c.label === initial.nationality,
    )?.code;
    if (matched) return matched;
    return initial.isCitizen ? "ZA" : "";
  });
  const [bio, setBio] = useState(initial.bio ?? "");
  // Phase 9.9  total years of experience. Stored as a string in form
  // state so blank means NULL (vs 0 which means "<1 yr"). Clamped to
  // 0..60 at submit time AND server-side in updateProfileBasics.
  const [yearsExperience, setYearsExperience] = useState<string>(
    initial.yearsExperience != null ? String(initial.yearsExperience) : "",
  );

  const cities = PROVINCES.find((p) => p.slug === province)?.cities ?? [];

  // Persist the in-flight edits so the locale switcher doesn't
  // discard them. Scoped to the signed-in user's own profile editor
  // (single instance per browser tab  no per-id scoping needed).
  const persistable = useMemo(
    () => ({
      displayName,
      profession,
      secondaryProfessions,
      seniority,
      province,
      city,
      nationalityCode,
      bio,
      yearsExperience,
    }),
    [
      displayName,
      profession,
      secondaryProfessions,
      seniority,
      province,
      city,
      nationalityCode,
      bio,
      yearsExperience,
    ],
  );
  const { clear: clearDraft } = useSessionDraft<typeof persistable>(
    "sebenza:profile-basics-draft",
    {
      state: persistable,
      onRestore: (draft) => {
        if (draft.displayName !== undefined) setDisplayName(draft.displayName);
        if (draft.profession !== undefined) setProfession(draft.profession);
        if (Array.isArray(draft.secondaryProfessions))
          setSecondaryProfessions(
            draft.secondaryProfessions.slice(0, SECONDARY_PROFESSIONS_MAX),
          );
        if (draft.seniority !== undefined) setSeniority(draft.seniority);
        if (draft.province !== undefined) setProvince(draft.province);
        if (draft.city !== undefined) setCity(draft.city);
        if (draft.nationalityCode !== undefined)
          setNationalityCode(draft.nationalityCode);
        if (draft.bio !== undefined) setBio(draft.bio);
        if (draft.yearsExperience !== undefined)
          setYearsExperience(draft.yearsExperience);
      },
    },
  );

  // 2026-08-28 (founder): the sidebar promised "Autosaves as you type"
  // while this form only saved on a mid-page button. Now it does what
  // the note says: a fingerprint of the persistable slice against the
  // last list the server accepted, debounced, with an honest status row.
  const fingerprint = JSON.stringify(persistable);
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const [lastAttempted, setLastAttempted] = useState<string | null>(null);
  const [hydratedAt] = useState(() => Date.now());
  const dirty = lastSaved !== null ? fingerprint !== lastSaved : false;
  const [baseline, setBaseline] = useState<string | null>(null);
  useEffect(() => {
    // The first fingerprint after mount (post draft-restore) is the
    // baseline; anything that differs from it later is unsaved.
    if (baseline !== null) return;
    const t = setTimeout(() => setBaseline(fingerprint), 50);
    return () => clearTimeout(t);
  }, [baseline, fingerprint]);
  const unsaved =
    baseline !== null &&
    (lastSaved !== null ? dirty : fingerprint !== baseline);

  useEffect(() => {
    if (!unsaved || pending) return;
    if (fingerprint === lastAttempted) return;
    if (Date.now() - hydratedAt < 300) return;
    const timer = setTimeout(() => persist(), 1200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unsaved, pending, fingerprint, lastAttempted]);

  function persist() {
    setMessage(null);
    setLastAttempted(fingerprint);
    setStatus("saving");
    startTransition(async () => {
      const yearsRaw = yearsExperience.trim();
      const yearsNum =
        yearsRaw === ""
          ? null
          : Math.max(0, Math.min(60, Math.floor(Number(yearsRaw))));
      let r: Awaited<ReturnType<typeof updateProfileBasics>>;
      try {
        r = await updateProfileBasics({
          displayName,
          profession,
          // Phase 13.10  belt-and-braces filter: dedupe + drop the
          // primary if a user added it as a secondary (the server
          // action refuses this combination anyway). Cap is enforced
          // again server-side for the curl / scripted-submit case.
          secondaryProfessions: Array.from(
            new Set(
              secondaryProfessions
                .map((s) => s.trim())
                .filter((s) => s.length > 0 && s !== profession),
            ),
          ).slice(0, SECONDARY_PROFESSIONS_MAX),
          seniority: seniority ?? null,
          city,
          province,
          // Phase 31 final shape  the server derives BOTH the display
          // label and the two-class citizen flag from this one code.
          nationality: nationalityCode,
          bio: bio || null,
          yearsExperience:
            yearsNum !== null && Number.isFinite(yearsNum) ? yearsNum : null,
        });
      } catch (e) {
        if (isStaleServerActionError(e) && reloadOnceForNewVersion()) return;
        setStatus("error");
        setMessage({ kind: "error", text: tStatus("statusError") });
        return;
      }
      if (r.ok) {
        // A typed "A | B" came back split: mirror it into the form and
        // treat THAT shape as the saved one, so no second save fires.
        const serverProfession = r.profession ?? profession;
        const serverSecondaries = r.secondaryProfessions ?? secondaryProfessions;
        const changed =
          serverProfession !== profession ||
          JSON.stringify(serverSecondaries) !== JSON.stringify(secondaryProfessions);
        const savedFingerprint = changed
          ? JSON.stringify({
              ...persistable,
              profession: serverProfession,
              secondaryProfessions: serverSecondaries,
            })
          : fingerprint;
        if (changed) {
          setProfession(serverProfession);
          setSecondaryProfessions(serverSecondaries);
        }
        setLastSaved(savedFingerprint);
        setBaseline(savedFingerprint);
        setStatus("saved");
        setSavedAt(
          new Date().toLocaleTimeString("en-ZA", {
            hour: "2-digit",
            minute: "2-digit",
          }),
        );
        clearDraft();
        router.refresh();
      } else {
        setStatus("error");
        setMessage({ kind: "error", text: r.message });
      }
    });
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    persist();
  }

  return (
    <form className="space-y-12" onSubmit={handleSubmit}>
      {/* Identity */}
      <section id="identity">
        {identityHeading}
        <div className="grid gap-5 md:grid-cols-2">
          <TextField
            id="displayName"
            label={labels.displayName}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            hint={labels.displayNameHelp}
            autoComplete="name"
          />
          {/* Phase 31 final shape  one nationality picker for everyone;
              no separate citizen control (the two-class flag is derived
              server-side). Never a gate: matching is by location + skill. */}
          <ComboboxField
            id="nationality"
            label={labels.nationality}
            value={nationalityCode}
            onChange={setNationalityCode}
            options={COUNTRIES.map((c) => ({
              value: c.code,
              label: c.label,
              leading: flagEmoji(c.code),
            }))}
            placeholder="Search countries…"
            helpText="Shown on your profile and in search results. Never a gate, Sebenza matches by location + skill."
            required
          />
        </div>
      </section>

      {/* Location */}
      <section id="location">
        {locationHeading}
        <div className="grid gap-5 md:grid-cols-2">
          <SelectField
            id="province"
            label={labels.province}
            value={province}
            name="province"
            onChange={(e) => {
              const next = (e.target as HTMLSelectElement).value;
              setProvince(next);
              const firstCity = PROVINCES.find((p) => p.slug === next)
                ?.cities[0]?.slug;
              if (firstCity) setCity(firstCity);
            }}
          >
            {PROVINCES.map((p) => (
              <option key={p.slug} value={p.slug}>
                {p.label}
              </option>
            ))}
          </SelectField>
          <SelectField
            id="city"
            label={labels.city}
            value={city}
            name="city"
            onChange={(e) => setCity((e.target as HTMLSelectElement).value)}
          >
            {cities.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.label}
              </option>
            ))}
          </SelectField>
        </div>
      </section>

      {/* Professional */}
      <section id="professional">
        {professionalHeading}
        <div className="grid gap-5 md:grid-cols-2">
          <ComboboxField
            id="profession"
            label={labels.profession}
            value={profession}
            name="profession"
            onChange={setProfession}
            options={professions.map((p) => ({
              value: p.slug,
              label: p.label,
              keywords: p.aliases,
            }))}
            placeholder="Search professions…"
            allowOther
            otherLabel="My profession isn't listed"
          />
          {/* Phase 13.10  secondary profession lanes. Capped at 3
              via the onChange + the server-side refine. Stores
              LABELS (matches profiles.profession convention).
              2026-08-19 (founder): suggesting is now allowed here too,
              matching the primary picker. A suggestion is NOT canonical
              until an admin promotes it, so the matcher's signal stays
              clean (the original D3 concern in PHASE_13_10_PLAN.md).
              Sits in the same grid cell as
              its sibling fields; spans both columns at md+ so the
              chips have room to breathe. */}
          <MultiSelectComboboxField
            label="Also experienced in (optional)"
            helpText={`Up to ${SECONDARY_PROFESSIONS_MAX} other professions you've worked in. Surfaces you to employers who search for those roles. Your headline stays the primary above.`}
            values={secondaryProfessions}
            onChange={(next) => {
              // 2026-10-20 (founder): free-text secondaries are allowed
              // until an admin approves them, same as the primary, so no
              // canonical filter here any more.
              const cleaned = Array.from(
                new Set(next.filter((v) => v && v !== profession)),
              ).slice(0, SECONDARY_PROFESSIONS_MAX);
              setSecondaryProfessions(cleaned);
            }}
            onOtherSubmit={(text) => {
              const label = text.trim();
              if (!label || label === profession) return;
              // Lands on the profile now; the save action sends every
              // custom part to the admin queue.
              setSecondaryProfessions((prev) =>
                Array.from(new Set([...prev, label])).slice(
                  0,
                  SECONDARY_PROFESSIONS_MAX,
                ),
              );
              setProfessionSuggestion(
                `"${label}" is on your profile now and goes to Sebenza for review. Employers find it by that name once it is approved.`,
              );
            }}
            options={professions.map((p) => ({
              value: p.label,
              label: p.label,
              keywords: p.aliases,
            }))}
            placeholder={
              secondaryProfessions.length >= SECONDARY_PROFESSIONS_MAX
                ? `${SECONDARY_PROFESSIONS_MAX} reached, remove one to add another`
                : "Search professions…"
            }
            allowOther
            otherLabel="My profession isn't listed"
            otherHint="Admins review new professions before they appear for everyone."
            className="md:col-span-2"
          />
          {professionSuggestion && (
            <p
              role="status"
              className="md:col-span-2 -mt-3 text-xs text-[color:var(--color-brand-strong)]"
            >
              {professionSuggestion}
            </p>
          )}
          <SelectField
            id="seniority"
            label={labels.seniority}
            value={seniority ?? "intermediate"}
            name="seniority"
            onChange={(e) =>
              setSeniority((e.target as HTMLSelectElement).value as Seniority)
            }
          >
            <option value="junior">Junior</option>
            <option value="intermediate">Intermediate</option>
            <option value="senior">Senior</option>
          </SelectField>
          {/* Phase 9.9  total years of experience. Optional; UI clamps
              0..60; blank = NULL ("rather not say"). 0 displays as "<1 yr"
              everywhere it renders. */}
          <TextField
            id="yearsExperience"
            name="yearsExperience"
            type="number"
            inputMode="numeric"
            min={0}
            max={60}
            label="Total years of experience"
            placeholder="e.g. 8"
            value={yearsExperience}
            onChange={(e) => setYearsExperience(e.target.value)}
            hint="How long you've been working in your field. Leave blank if you'd rather not say."
          />
          <TextareaField
            id="bio"
            label={labels.bio}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            hint={labels.bioHelp}
            wrapperClassName="md:col-span-2"
          />
        </div>
      </section>

      {message && (
        <p
          className={
            message.kind === "ok"
              ? "text-sm text-[color:var(--color-employed)]"
              : "text-sm text-[color:var(--color-danger)]"
          }
        >
          {message.text}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-md)] border-2 border-[color:var(--color-ink)] bg-[color:var(--color-paper)] p-5">
        <div>
          <div className="text-[0.72rem] uppercase tracking-[0.22em] text-[color:var(--color-ink-soft)]">
            {labels.completenessLive}
          </div>
          <ProfileCompleteness value={initial.completeness} />
        </div>
        <p
          role="status"
          aria-live="polite"
          className={
            "text-[0.7rem] uppercase tracking-[0.18em] " +
            (status === "error"
              ? "text-[color:var(--color-danger)]"
              : unsaved || status === "saving"
                ? "text-[color:var(--color-accent)]"
                : "text-[color:var(--color-ink-soft)]")
          }
        >
          {status === "saving" || pending
            ? tStatus("statusSaving")
            : unsaved
              ? tStatus("statusUnsaved")
              : status === "saved" && savedAt
                ? tStatus("statusSaved", { time: savedAt })
                : status === "error"
                  ? tStatus("statusError")
                  : tStatus("autosaveHint")}
        </p>
      </div>
    </form>
  );
}
