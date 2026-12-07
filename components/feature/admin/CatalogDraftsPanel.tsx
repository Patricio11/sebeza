"use client";

/**
 * 2026-08  AI-drafted catalogue growth (COMPASS_FUEL_PLAN B).
 * Pick skills → the LLM drafts SA-grounded learning routes → each draft
 * is edited/approved/rejected here. Only approved rows join the living
 * catalog; the model never supplies a URL (the admin adds a verified one).
 */

import { useState, useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Search,
  X,
} from "lucide-react";
import { SebenzaStar } from "@/components/ui/SebenzaStar";
import { BrandDialog } from "@/components/ui/BrandDialog";
import { Button } from "@/components/ui/Button";
import { ComboboxField } from "@/components/ui/ComboboxField";
import {
  LearningPathFields,
  safeHttpUrl,
  splitSkillNames,
  type PathFormState,
} from "@/components/feature/admin/LearningPathFields";
import {
  requestCatalogDrafts,
  approveCatalogDraft,
  rejectCatalogDraft,
  type CatalogDraftRow,
} from "@/lib/admin/catalog-drafts";

interface SkillOpt {
  slug: string;
  label: string;
}

interface Coverage {
  gaps: Array<{
    slug: string;
    label: string;
    seekers: number;
    roles: string[];
  }>;
  coveredCount: number;
  neededCount: number;
}

export function CatalogDraftsPanel({
  skills,
  drafts,
  coverage,
}: {
  skills: SkillOpt[];
  drafts: CatalogDraftRow[];
  coverage?: Coverage;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [picked, setPicked] = useState<string[]>([]);
  const [pick, setPick] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Draft ids that existed before the latest drafting run: anything not
  // in here afterwards is new, gets a "New" tag and opens for review.
  const [baseline, setBaseline] = useState<string[] | null>(null);
  const [autoOpen, setAutoOpen] = useState(false);
  const [reviewId, setReviewId] = useState<string | null>(null);

  const fresh = baseline ? drafts.filter((d) => !baseline.includes(d.id)) : [];
  const openId = reviewId ?? (autoOpen ? (fresh[0]?.id ?? null) : null);
  const openDraft = drafts.find((d) => d.id === openId) ?? null;

  const bySlug = new Map(skills.map((s) => [s.slug, s.label]));

  function addPick(slug: string) {
    setPick("");
    if (!slug || picked.includes(slug) || picked.length >= 8) return;
    setPicked((p) => [...p, slug]);
  }

  function draft() {
    setError(null);
    setNotice(null);
    const before = drafts.map((d) => d.id);
    startTransition(async () => {
      const res = await requestCatalogDrafts({ skillSlugs: picked });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setBaseline(before);
      setReviewId(null);
      setAutoOpen(true);
      setNotice(
        `${res.drafted} draft${res.drafted === 1 ? " is" : "s are"} ready. Nothing is live yet: review ${res.drafted === 1 ? "it" : "each one"}, add the real course link, then approve or reject.`,
      );
      setPicked([]);
      router.refresh();
    });
  }

  function closeReview() {
    setReviewId(null);
    setAutoOpen(false);
  }

  return (
    <section
      aria-labelledby="catalog-drafts-h"
      className="mb-8 rounded-[var(--radius-md)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] p-5"
    >
      <h2
        id="catalog-drafts-h"
        className="flex items-center gap-2 font-display text-lg"
      >
        <SebenzaStar
          className="size-4 text-[color:var(--color-accent)]"
          aria-hidden="true"
        />
        Draft catalogue entries with AI
      </h2>
      <p className="mt-1 max-w-2xl text-xs text-[color:var(--color-ink-soft)]">
        Pick up to 8 skills; the model proposes SA-grounded learning routes
        (SETA / TVET / free). Nothing reaches seekers until you approve it. Uses
        the active LLM provider and the curriculum drafting switch on
        /admin/llm.
      </p>

      {coverage && coverage.neededCount > 0 && (
        <div className="mt-4 rounded-[var(--radius-sm)] border border-dashed border-[color:var(--color-ink)] bg-[color:var(--color-paper)] p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-[0.7rem] uppercase tracking-[0.2em] text-[color:var(--color-ink)]">
              Skills your seekers need that have no course
            </h3>
            <span className="text-xs tabular text-[color:var(--color-ink-soft)]">
              {coverage.coveredCount} of {coverage.neededCount} core and
              expected skills covered
            </span>
          </div>
          {coverage.gaps.length === 0 ? (
            <p className="mt-2 text-xs text-[color:var(--color-ink-soft)]">
              Every core and expected skill for the roles on the platform has at
              least one course.
            </p>
          ) : (
            <>
              <p className="mt-1 text-xs text-[color:var(--color-ink-soft)]">
                From the roles real seekers hold. The number is how many
                seekers&rsquo; roles need the skill. Tap to add it to the draft
                list.
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {coverage.gaps.map((g) => {
                  const on = picked.includes(g.slug);
                  return (
                    <button
                      key={g.slug}
                      type="button"
                      title={g.roles.join(", ")}
                      disabled={on || picked.length >= 8}
                      onClick={() => addPick(g.slug)}
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-[var(--radius-pill)] border border-[color:var(--color-hairline)] bg-[color:var(--color-surface)] px-2.5 py-1 text-xs hover:border-[color:var(--color-ink)] disabled:opacity-40"
                    >
                      {g.label}
                      <span className="tabular text-[color:var(--color-ink-soft)]">
                        {g.seekers}
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-end gap-2">
        <div className="w-64">
          <ComboboxField
            id="catalog-draft-skill"
            label="Skill"
            value={pick}
            onChange={addPick}
            options={skills
              .filter((s) => !picked.includes(s.slug))
              .map((s) => ({ value: s.slug, label: s.label }))}
            placeholder="Search skills…"
          />
        </div>
        <Button
          type="button"
          variant="primary"
          size="sm"
          disabled={pending || picked.length === 0}
          onClick={draft}
        >
          {pending ? (
            <Loader2
              className="mr-1.5 size-3.5 animate-spin"
              aria-hidden="true"
            />
          ) : (
            <SebenzaStar className="mr-1.5 size-3.5" aria-hidden="true" />
          )}
          {pending
            ? "Drafting…"
            : picked.length > 0
              ? `Draft for ${picked.length} skill${picked.length === 1 ? "" : "s"}`
              : "Draft"}
        </Button>
      </div>
      {picked.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {picked.map((slug) => (
            <button
              key={slug}
              type="button"
              onClick={() => setPicked((p) => p.filter((s) => s !== slug))}
              className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-[color:var(--color-hairline)] px-2.5 py-1 text-xs hover:border-[color:var(--color-danger)]"
            >
              {bySlug.get(slug) ?? slug}
              <X className="size-3" aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
      {pending && (
        <p
          role="status"
          className="mt-3 flex items-center gap-2 rounded-[var(--radius-sm)] border border-[color:var(--color-hairline)] bg-[color:var(--color-paper)] px-3 py-2 text-sm"
        >
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          The model is writing the drafts. This usually takes under a minute;
          they open here for review as soon as they land.
        </p>
      )}
      {notice && !pending && (
        <div
          role="status"
          className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[color:var(--color-brand)] bg-[color:var(--color-brand-tint)] px-4 py-3 text-sm text-[color:var(--color-ink)]"
        >
          <span className="flex min-w-0 items-start gap-2">
            <CheckCircle2
              className="mt-0.5 size-4 shrink-0 text-[color:var(--color-brand-strong)]"
              aria-hidden="true"
            />
            {notice}
          </span>
          {drafts.length > 0 && (
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => setReviewId((fresh[0] ?? drafts[0]!).id)}
            >
              Review {drafts.length === 1 ? "the draft" : "the drafts"}
            </Button>
          )}
        </div>
      )}
      {error && (
        <p
          role="alert"
          className="mt-3 rounded-[var(--radius-sm)] border border-[color:var(--color-danger)] px-3 py-2 text-sm text-[color:var(--color-danger)]"
        >
          {error}
        </p>
      )}

      <div
        id="catalog-drafts-review"
        className="mt-5 border-t border-[color:var(--color-hairline)] pt-4"
      >
        <h3 className="flex items-baseline gap-2 text-[0.7rem] uppercase tracking-[0.2em] text-[color:var(--color-ink)]">
          Drafts waiting for your review
          <span className="tabular text-[color:var(--color-ink-soft)]">
            {drafts.length}
          </span>
        </h3>
        {drafts.length === 0 ? (
          <p className="mt-2 text-sm text-[color:var(--color-ink-soft)]">
            None. New drafts appear here, and nothing joins the catalogue until
            you approve it.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {drafts.map((d) => {
              const p = d.payload as Record<string, unknown>;
              const isNew = fresh.some((f) => f.id === d.id);
              return (
                <li
                  key={d.id}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border bg-[color:var(--color-paper)] p-3 ${
                    isNew
                      ? "border-[color:var(--color-brand)]"
                      : "border-[color:var(--color-hairline)]"
                  }`}
                >
                  <div className="min-w-0 text-sm">
                    <strong className="block">
                      {isNew && (
                        <span className="mr-2 rounded-[var(--radius-pill)] bg-[color:var(--color-brand)] px-2 py-0.5 align-middle text-[0.6rem] uppercase tracking-[0.16em] text-white">
                          New
                        </span>
                      )}
                      {String(p.title ?? "Untitled draft")}
                    </strong>
                    <span className="text-[color:var(--color-ink-soft)]">
                      {String(p.provider ?? "")}
                      {" · for "}
                      {d.skillSlugs.map((s) => bySlug.get(s) ?? s).join(", ")}
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setReviewId(d.id)}
                  >
                    Review
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {openDraft && (
        <DraftDialog
          key={openDraft.id}
          draft={openDraft}
          skills={skills}
          position={drafts.findIndex((d) => d.id === openDraft.id)}
          total={drafts.length}
          onGo={(delta) => {
            const i = drafts.findIndex((d) => d.id === openDraft.id) + delta;
            if (drafts[i]) setReviewId(drafts[i]!.id);
          }}
          onClose={closeReview}
          onResolved={(message) => {
            const i = drafts.findIndex((d) => d.id === openDraft.id);
            const next = drafts[i + 1] ?? drafts.find((d) => d.id !== openDraft.id);
            setAutoOpen(false);
            setReviewId(next?.id ?? null);
            setNotice(
              next ? message : `${message} No drafts left to review.`,
            );
            router.refresh();
          }}
        />
      )}
    </section>
  );
}

function toForm(p: Record<string, unknown>): PathFormState {
  return {
    title: String(p.title ?? ""),
    provider: String(p.provider ?? ""),
    providerKind: String(p.providerKind ?? "open"),
    cost: (["free", "subsidised", "paid"].includes(String(p.cost))
      ? String(p.cost)
      : "free") as PathFormState["cost"],
    costNote: String(p.costNote ?? ""),
    outcome: String(p.outcome ?? ""),
    durationWeeks: String(p.durationWeeks ?? "8"),
    skills: Array.isArray(p.unlocksSkills) ? (p.unlocksSkills as string[]) : [],
    national: Boolean(p.national),
    url: "",
    sebenzaReviewed: false,
  };
}

/**
 * Review one AI draft: every field labelled and editable on the left; on
 * the right, what the draft was for and the one check that matters (the
 * model can invent a course, so the admin confirms it is real).
 */
function DraftDialog({
  draft,
  skills,
  position,
  total,
  onGo,
  onClose,
  onResolved,
}: {
  draft: CatalogDraftRow;
  skills: SkillOpt[];
  position: number;
  total: number;
  onGo: (delta: number) => void;
  onClose: () => void;
  onResolved: (message: string) => void;
}) {
  const [form, setForm] = useState<PathFormState>(() => toForm(draft.payload));
  const [confirmedReal, setConfirmedReal] = useState(false);
  const [busy, setBusy] = useState<null | "approve" | "reject">(null);
  const [error, setError] = useState<string | null>(null);

  const bySlug = new Map(skills.map((s) => [s.slug, s.label]));
  const link = safeHttpUrl(form.url);
  const noLink = form.url.trim() === "";
  const { linked, unlinked } = splitSkillNames(form.skills, skills);
  const blocker =
    unlinked.length > 0
      ? "Remove the names that are not in the skills list first."
      : linked.length === 0
        ? "Pick at least one skill this course builds."
        : noLink && !confirmedReal
          ? "Add the course link, or tick the box to confirm the course is real."
          : null;
  const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(
    `${form.title} ${form.provider}`.trim(),
  )}`;

  async function approve() {
    setError(null);
    setBusy("approve");
    const res = await approveCatalogDraft({
      id: draft.id,
      payload: {
        title: form.title,
        provider: form.provider,
        providerKind: form.providerKind as
          "seta" | "tvet" | "university" | "open",
        cost: form.cost,
        costNote: form.costNote || null,
        outcome: form.outcome,
        durationWeeks: Number(form.durationWeeks) || 0,
        unlocksSkills: linked,
        national: form.national,
        url: form.url.trim() || null,
      },
    });
    setBusy(null);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    onResolved(
      `Approved "${form.title}". It is in the catalogue under All paths, shown to seekers who need its skills.`,
    );
  }

  async function reject() {
    setError(null);
    setBusy("reject");
    const res = await rejectCatalogDraft({ id: draft.id });
    setBusy(null);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    onResolved(`Rejected the draft "${form.title}". Nothing was added.`);
  }

  return (
    <BrandDialog
      open
      onClose={onClose}
      pending={busy !== null}
      maxWidth="wide"
      eyebrow={`AI draft · ${position + 1} of ${total} to review`}
      title={form.title || "Untitled draft"}
      footer={
        <>
          <button
            type="button"
            disabled={busy !== null}
            onClick={reject}
            className="mr-auto inline-flex min-h-10 items-center gap-1.5 rounded-[var(--radius-pill)] px-3 text-sm text-[color:var(--color-danger)] hover:bg-[color:var(--color-surface-sunk)] disabled:opacity-50"
          >
            {busy === "reject" ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <X className="size-4" aria-hidden="true" />
            )}
            Reject draft
          </button>
          {blocker && (
            <span className="max-w-xs text-xs text-[color:var(--color-ink-soft)]">
              {blocker}
            </span>
          )}
          <Button
            type="button"
            variant="primary"
            size="md"
            disabled={busy !== null || blocker !== null}
            onClick={approve}
          >
            {busy === "approve" ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Check className="size-4" aria-hidden="true" />
            )}
            Approve into catalogue
          </Button>
        </>
      }
    >
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(260px,1fr)]">
        <div>
          <LearningPathFields
            idPrefix={`draft-${draft.id}`}
            form={form}
            onChange={setForm}
            skills={skills}
            urlLabel="Verified course link"
            urlHint="you add it; the model never does"
          />
          {noLink && (
            <label className="mt-4 flex items-start gap-2 rounded-[var(--radius-sm)] border border-[color:var(--color-accent)] bg-[color:var(--color-accent-tint)] px-3 py-2.5 text-sm text-[color:var(--color-ink)]">
              <input
                type="checkbox"
                checked={confirmedReal}
                onChange={(e) => setConfirmedReal(e.target.checked)}
                className="mt-0.5 size-4 accent-[color:var(--color-brand)]"
              />
              <span>
                No link added. I checked that this course and provider are real
                and open to seekers.
              </span>
            </label>
          )}
          {error && (
            <p
              role="alert"
              className="mt-4 rounded-[var(--radius-sm)] border border-[color:var(--color-danger)] px-3 py-2 text-sm text-[color:var(--color-danger)]"
            >
              {error}
            </p>
          )}
        </div>

        <aside className="space-y-5 max-lg:order-first max-lg:border-b max-lg:border-[color:var(--color-hairline)] max-lg:pb-5 lg:border-l lg:border-[color:var(--color-hairline)] lg:pl-8">
          {total > 1 && (
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={busy !== null || position === 0}
                onClick={() => onGo(-1)}
                className="inline-flex min-h-9 items-center gap-1 rounded-[var(--radius-pill)] border border-[color:var(--color-hairline)] px-3 text-xs disabled:opacity-40"
              >
                <ChevronLeft className="size-3.5" aria-hidden="true" />
                Previous
              </button>
              <span className="text-xs tabular text-[color:var(--color-ink-soft)]">
                {position + 1} of {total}
              </span>
              <button
                type="button"
                disabled={busy !== null || position === total - 1}
                onClick={() => onGo(1)}
                className="inline-flex min-h-9 items-center gap-1 rounded-[var(--radius-pill)] border border-[color:var(--color-hairline)] px-3 text-xs disabled:opacity-40"
              >
                Later
                <ChevronRight className="size-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          <div className="rounded-[var(--radius-md)] border border-[color:var(--color-hairline)] bg-[color:var(--color-paper)] p-4">
            <p className="flex items-center gap-2 text-[0.7rem] uppercase tracking-[0.2em] text-[color:var(--color-ink)]">
              <SebenzaStar
                className="size-3.5 text-[color:var(--color-accent)]"
                aria-hidden="true"
              />
              Written by AI, not live
            </p>
            <p className="mt-2 text-sm text-[color:var(--color-ink-soft)]">
              Drafted for{" "}
              <strong className="text-[color:var(--color-ink)]">
                {draft.skillSlugs.map((s) => bySlug.get(s) ?? s).join(", ")}
              </strong>
              {draft.rawModel ? ` by ${draft.rawModel}` : ""}. No seeker sees
              it until you approve.
            </p>
          </div>

          <div>
            <h3 className="text-[0.7rem] uppercase tracking-[0.2em] text-[color:var(--color-ink)]">
              Check it is real
            </h3>
            <p className="mt-2 text-sm text-[color:var(--color-ink-soft)]">
              The model can invent a course name. Find it on the
              provider&rsquo;s own site, then paste that page as the link.
            </p>
            <a
              href={link ?? searchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-[var(--radius-pill)] border border-[color:var(--color-ink)] px-4 text-sm font-medium hover:bg-[color:var(--color-surface-sunk)]"
            >
              <Search className="size-4" aria-hidden="true" />
              {link ? "Open the course link" : "Search for this course"}
            </a>
            <ul className="mt-3 space-y-1.5 text-sm text-[color:var(--color-ink-soft)]">
              <li>The provider really offers this course.</li>
              <li>Cost, duration and outcome match what the provider says.</li>
              <li>The skills are ones this course actually teaches.</li>
            </ul>
          </div>

          <p className="border-t border-[color:var(--color-hairline)] pt-4 text-xs text-[color:var(--color-ink-soft)]">
            After approval it appears under All paths. Rejecting discards the
            draft and adds nothing.
          </p>
        </aside>
      </div>
    </BrandDialog>
  );
}
